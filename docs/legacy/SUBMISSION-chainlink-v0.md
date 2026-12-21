# LongToKit: hồ sơ nộp bài

## One-liner (EN)
LongToKit gives AI agents safety rails for the long tail of crypto. Chainlink CRE turns CoinGecko onchain data into a consensus-verified price and risk oracle. RugGuard enforces it onchain, Chainlink Data Feeds cross-check prices, VRF runs fair community airdrops, and every service is agent-payable over x402.

## Vấn đề
- AI agent ngày càng giao dịch token long-tail (memecoin, token mới, small-cap). Phần lớn các token này **không có oracle**.
- Agent có thể "ảo giác" hoặc bị prompt injection rồi mua phải honeypot. Hiện chưa có lớp nào chặn việc đó **ở tầng onchain**.
- Giá của token nhỏ rất dễ bị thao túng qua pool mỏng.

## Giải pháp: 5 module

1. **#1 CRE Long-tail Oracle.** Mỗi node trong DON tự gọi CoinGecko onchain API. Dữ liệu được lấy median consensus theo từng trường, sau đó tính risk score một cách deterministic. Báo cáo đã ký được ghi vào `LongToOracle` trên Sepolia.
2. **#2 Agent-payable catalog.** `/api/catalog` cho agent tự khám phá dịch vụ và trả phí từng lần gọi bằng USDC qua x402 (HTTP 402), không cần API key.
3. **#3 RugGuard.** Agent swap qua `guardedCall()`. Giao dịch sẽ revert nếu token có cờ honeypot, risk cao, thanh khoản thấp hoặc dữ liệu đã cũ.
4. **#6 Hybrid Sanity Check.** So giá USD của CoinGecko với giá pool (tính bằng ETH) × Chainlink ETH/USD. Chênh hơn 3% thì chặn.
5. **#8 Fair Airdrop.** Danh sách đủ điều kiện lấy từ trades trên CoinGecko và được commit hash lên chain. Chainlink VRF v2.5 bốc người thắng onchain.

## Điểm khác biệt
- Agent trả tiền cho đúng **cùng một risk model** mà hợp đồng onchain thực thi: code trong `core/` vừa được bundle vào WASM của CRE, vừa được dùng trong API.
- Kết hợp 4 thành phần của Chainlink trong một luồng: CRE, Data Feeds, VRF, và x402 + workflow marketplace.

## Kịch bản video demo (khoảng 3 phút, quay trên UI Next.js + Sepolia thật)

| Thời gian | Màn hình | Lời thoại gợi ý |
|---|---|---|
| 0:00–0:20 | Trang Analyzer | "Agent giao dịch token long-tail không có oracle, không có guard. LongToKit giải quyết điều đó bằng Chainlink." |
| 0:20–0:45 | Setup (đã deploy sẵn), mở Etherscan | "5 hợp đồng trên Sepolia, VRF subscription đã nạp ETH." |
| 0:45–1:15 | #1 Oracle → Push report → Etherscan | "Report đúng định dạng CRE đi qua Chainlink forwarder vào LongToOracle. Đây cũng là workflow chạy trên DON." |
| 1:15–1:45 | #3 RugGuard: GOODCAT pass, TRAPDOG revert | "Agent có ảo giác cũng không mua được honeypot: hợp đồng revert TradeBlocked." |
| 1:45–2:05 | #6 Sanity | "Hợp đồng đọc Chainlink ETH/USD thật: PUMPAI lệch 39%, bị chặn." |
| 2:05–2:35 | #8 Airdrop (round đã chạy trước đó) | "Danh sách từ CoinGecko, hash commit onchain, VRF bốc người thắng." |
| 2:35–2:55 | #2 x402: Pay & call | "Agent trả 1 cent USDC mỗi lần gọi, không cần API key." |
| 2:55–3:00 | README bảng tests | "Contracts, workflow CRE, e2e đều pass." |

## Checklist trước khi nộp
- [ ] `npm run dev`, kết nối MetaMask (Sepolia, khoảng 0.3 ETH), rồi Setup → Deploy all → Set up VRF.
- [ ] #1 Push report; lưu link tx.
- [ ] #3 chạy guardedCall cho GOODCAT (tx thành công) và TRAPDOG (revert).
- [ ] #8 tạo round và chờ VRF; lưu link tx của callback.
- [ ] (Tuỳ chọn) `X402_PAY_TO` + USDC Base Sepolia để demo #2 trả tiền thật.
- [ ] (Điểm cộng) cài CRE CLI và chạy `cre workflow simulate ... --broadcast` với COINGECKO_API_KEY.
- [ ] Dán địa chỉ hợp đồng và tx hash vào README, quay video, push GitHub.
