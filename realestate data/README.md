# 아파트 매매 실거래가 API

국토교통부의 [아파트 매매 실거래가 자료](https://www.data.go.kr/data/15126469/openapi.do)를 Cloudflare Pages Function으로 조회합니다. 공공데이터 API 키는 브라우저에 노출하지 않고 서버 환경 변수로 보관합니다.

## 설정

1. data.go.kr에서 해당 API의 활용 신청 후 서비스 키를 발급합니다.
2. Cloudflare Pages 프로젝트의 **Settings → Variables and Secrets**에서 `DATA_GO_KR_SERVICE_KEY` 이름의 Secret을 만들고 발급받은 서비스 키를 값으로 저장합니다.
3. 저장소를 Cloudflare Pages에 배포합니다. 함수 파일은 `functions/api/apt-trades.js`이며 별도 패키지 설치 없이 Pages Functions에서 실행됩니다.

로컬에서 Pages 개발 서버를 사용할 때는 프로젝트 환경 변수로 같은 이름의 서비스 키를 설정해야 합니다. 키를 HTML, JavaScript, Git에 직접 넣지 마세요.

`regional-analysis.html` 파일을 직접 열거나 Live Server로 미리보기하면 배포된 Pages API를 호출합니다. 따라서 인터넷 연결이 필요하며, API 키는 로컬 브라우저에 전달되지 않습니다.

## 호출 방법

```text
GET /api/apt-trades?regionCode=41281&month=202610
```

- `regionCode`: 지원하는 법정동 시군구 코드. 현재 고양시 3개 구와 서울시 25개 구를 지원합니다.
- `month`: 계약 월(YYYYMM). 2006년 1월부터 현재 월까지 조회할 수 있습니다.
- 서울시·고양시 외 지역은 `functions/api/apt-trades.js`의 `REGIONS` 목록에 코드와 이름을 추가해야 합니다.

성공 응답에는 거래 내역(`records`)과 조회 결과 요약(`analysis`)이 포함됩니다. 금액은 API 원자료 단위인 만원이며, 요약에는 거래 건수·아파트 단지 수·평균/중앙 거래금액·평균 ㎡당 거래금액이 포함됩니다. 실거래 내역은 사용자가 지역과 계약 월을 선택할 때 API에서 가져옵니다.

# 상업·업무용 부동산 매매 실거래가 API

상업·업무용 부동산 매매 실거래는 국토교통부 `RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade` 공개 API를 사용합니다. Cloudflare Pages 함수는 `functions/api/commercial-trades.js`이며 기존 아파트 API와 같은 `DATA_GO_KR_SERVICE_KEY` 환경 변수를 사용합니다.

호출 방법:

```text
GET /api/commercial-trades?regionCode=41281&month=202610
```
