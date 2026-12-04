const API_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade";
const PAGE_SIZE = 1000;
const MAX_RECORDS = 10000;

const REGIONS = {
  "41281": "고양시 덕양구",
  "41285": "고양시 일산동구",
  "41287": "고양시 일산서구",
  "11110": "서울시 종로구",
  "11140": "서울시 중구",
  "11170": "서울시 용산구",
  "11200": "서울시 성동구",
  "11215": "서울시 광진구",
  "11230": "서울시 동대문구",
  "11260": "서울시 중랑구",
  "11290": "서울시 성북구",
  "11305": "서울시 강북구",
  "11320": "서울시 도봉구",
  "11350": "서울시 노원구",
  "11380": "서울시 은평구",
  "11410": "서울시 서대문구",
  "11440": "서울시 마포구",
  "11470": "서울시 양천구",
  "11500": "서울시 강서구",
  "11530": "서울시 구로구",
  "11545": "서울시 금천구",
  "11560": "서울시 영등포구",
  "11590": "서울시 동작구",
  "11620": "서울시 관악구",
  "11650": "서울시 서초구",
  "11680": "서울시 강남구",
  "11710": "서울시 송파구",
  "11740": "서울시 강동구",
};

function jsonResponse(data, status, cacheControl = "no-store") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Cache-Control": cacheControl,
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function decodeXml(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (entity, name) {
    if (name[0] === "#") {
      const codePoint = name[1].toLowerCase() === "x"
        ? parseInt(name.slice(2), 16)
        : parseInt(name.slice(1), 10);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    }

    return {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
    }[name.toLowerCase()] || entity;
  });
}

function readXmlTag(xml, tagName) {
  const expression = new RegExp("<" + tagName + ">([\\s\\S]*?)</" + tagName + ">", "i");
  const match = xml.match(expression);
  return match ? decodeXml(match[1]).trim() : "";
}

function parsePage(xml, serviceKey) {
  if (!/<response[\s>]/i.test(xml)) {
    throw new Error("Unexpected XML response from data.go.kr.");
  }

  const resultCode = readXmlTag(xml, "resultCode");
  const resultMessage = readXmlTag(xml, "resultMsg");
  if (resultCode && !["00", "000", "0000", "03"].includes(resultCode)) {
    const safeMessage = resultMessage
      .split(serviceKey).join("[redacted]")
      .split(encodeURIComponent(serviceKey)).join("[redacted]")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[^A-Za-z0-9 .:_-]/g, " ")
      .trim()
      .slice(0, 120);
    throw new Error("data.go.kr returned result code " + resultCode + (safeMessage ? ": " + safeMessage : "") + ".");
  }

  const records = Array.from(xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi), function (match) {
    const fields = Object.create(null);
    for (const field of match[1].matchAll(/<([A-Za-z][A-Za-z0-9]*)>([\s\S]*?)<\/\1>/g)) {
      fields[field[1]] = decodeXml(field[2]).trim();
    }

    return {
      apartment: fields.aptNm || "",
      legalDong: fields.umdNm || "",
      lotNumber: fields.jibun || "",
      buildYear: fields.buildYear || "",
      area: fields.excluUseAr || "",
      floor: fields.floor || "",
      dealYear: fields.dealYear || "",
      dealMonth: fields.dealMonth || "",
      dealDay: fields.dealDay || "",
      amount: fields.dealAmount || "",
      transactionType: fields.dealingGbn || "",
    };
  });

  return {
    resultCode,
    totalCount: Number(readXmlTag(xml, "totalCount")) || 0,
    records,
  };
}

function summarizeRecords(records) {
  const amounts = [];
  const unitPrices = [];
  const apartments = new Set();

  for (const record of records) {
    if (record.apartment) apartments.add(record.apartment);

    const amount = Number(String(record.amount).replace(/,/g, "").trim());
    if (!Number.isFinite(amount) || amount <= 0) continue;
    amounts.push(amount);

    const area = Number(record.area);
    if (Number.isFinite(area) && area > 0) {
      unitPrices.push(amount / area);
    }
  }

  amounts.sort((left, right) => left - right);
  const middle = Math.floor(amounts.length / 2);
  const medianAmount = amounts.length
    ? amounts.length % 2
      ? amounts[middle]
      : (amounts[middle - 1] + amounts[middle]) / 2
    : null;

  return {
    transactionCount: records.length,
    apartmentCount: apartments.size,
    averageAmount: amounts.length
      ? Math.round(amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length)
      : null,
    medianAmount: medianAmount === null ? null : Math.round(medianAmount),
    averageUnitPrice: unitPrices.length
      ? Math.round(unitPrices.reduce((sum, price) => sum + price, 0) / unitPrices.length * 10) / 10
      : null,
  };
}

async function fetchPage(serviceKey, regionCode, month, pageNo) {
  const url = new URL(API_URL);
  url.searchParams.set("LAWD_CD", regionCode);
  url.searchParams.set("DEAL_YMD", month);
  url.searchParams.set("serviceKey", serviceKey);
  url.searchParams.set("pageNo", String(pageNo));
  url.searchParams.set("numOfRows", String(PAGE_SIZE));

  let response;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetch(url, {
        headers: { Accept: "application/xml, text/xml" },
        signal: AbortSignal.timeout(15000),
      });
      break;
    } catch (error) {
      if (attempt === 1 || !(error instanceof TypeError)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  if (!response.ok) {
    throw new Error("data.go.kr returned HTTP " + response.status + ".");
  }

  return parsePage(await response.text(), serviceKey);
}

export async function onRequestGet({ request, env }) {
  const requestUrl = new URL(request.url);
  const regionCode = requestUrl.searchParams.get("regionCode") || "";
  const month = requestUrl.searchParams.get("month") || "";
  const monthMatch = /^(\d{4})(0[1-9]|1[0-2])$/.exec(month);

  if (!Object.prototype.hasOwnProperty.call(REGIONS, regionCode)) {
    return jsonResponse({ error: "지원하지 않는 지역입니다." }, 400);
  }

  if (!monthMatch || Number(monthMatch[1]) < 2006) {
    return jsonResponse({ error: "계약 월을 YYYYMM 형식으로 입력해 주세요." }, 400);
  }

  const requestedMonth = Number(monthMatch[1]) * 100 + Number(monthMatch[2]);
  const now = new Date();
  const currentMonth = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
  if (requestedMonth > currentMonth) {
    return jsonResponse({ error: "아직 도래하지 않은 계약 월은 조회할 수 없습니다." }, 400);
  }

  if (typeof env.DATA_GO_KR_SERVICE_KEY !== "string" || !env.DATA_GO_KR_SERVICE_KEY.trim()) {
    return jsonResponse({ error: "서버의 공공데이터 API 키 설정이 필요합니다." }, 503);
  }

  try {
    const firstPage = await fetchPage(env.DATA_GO_KR_SERVICE_KEY.trim(), regionCode, month, 1);
    if (firstPage.totalCount > MAX_RECORDS) {
      return jsonResponse({ error: "조회 결과가 너무 많습니다. 다른 계약 월을 선택해 주세요." }, 502);
    }

    const records = firstPage.records.slice();
    const pageCount = Math.ceil(firstPage.totalCount / PAGE_SIZE);
    for (let pageNo = 2; pageNo <= pageCount; pageNo += 1) {
      const page = await fetchPage(env.DATA_GO_KR_SERVICE_KEY.trim(), regionCode, month, pageNo);
      records.push(...page.records);
    }

    return jsonResponse({
      region: REGIONS[regionCode],
      regionCode,
      month,
      totalCount: firstPage.totalCount,
      analysis: summarizeRecords(records),
      records,
    }, 200, "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    const detail = /^(?:data\.go\.kr returned HTTP \d+\.|data\.go\.kr returned result code [A-Za-z0-9_-]+(?:: [A-Za-z0-9 .:_-]{1,120})?\.|Unexpected XML response from data\.go\.kr\.)$/.test(errorMessage)
      ? errorMessage
      : error instanceof Error && error.name === "TimeoutError"
        ? "data.go.kr 응답 시간 초과"
        : error instanceof TypeError
          ? "data.go.kr 네트워크 연결 실패"
          : "data.go.kr 연결 오류";
    console.error("Apartment transaction lookup failed:", errorMessage);
    return jsonResponse({
      error: "공공데이터 조회에 실패했습니다. 잠시 후 다시 시도해 주세요.",
      detail,
    }, 502);
  }
}
