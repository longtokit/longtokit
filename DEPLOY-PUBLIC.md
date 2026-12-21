# Đưa LongToKit lên public (Vercel)

Mục tiêu: một đường link duy nhất mà ai mở cũng dùng được ngay, chung một bộ hợp đồng trên Sepolia, không cần cài đặt hay setup gì.

## 1. Chốt bộ hợp đồng dùng chung (làm 1 lần, trên máy bạn)

```bash
npm run dev                      # http://localhost:3000
```
- Vào **Setup**, bấm **Redeploy (keeps your VRF subscription)**. Bản `FairAirdrop` mới cho phép mọi người tự tạo airdrop và tự trả phí VRF.
- Khi deploy xong, app **tự ghi địa chỉ vào `lib/deployment.json`**. Nếu không muốn deploy lại, bấm **Publish for everyone** để ghi bộ hiện tại.
- Kiểm tra: `cat lib/deployment.json` phải có `LongToOracle`, `RugGuard`… và `vrfSubId`.

## 2. Deploy lên Vercel (bản Solana + EVM)

Hướng dẫn chi tiết: `../docs/v1-sol/03-deploy-public-vercel.md`

```bash
npx vercel login                          # đăng nhập (mở trình duyệt)
npx vercel link                           # tạo hoặc chọn project
npm run deploy:env                        # đẩy biến từ .env lên Vercel (không in secret, KHÔNG đẩy khoá ví)
npm run deploy                            # = npx vercel --prod, in ra đường link public
npm run deploy:env -- https://<link>.vercel.app && npm run deploy   # lần 2: ghi NEXT_PUBLIC_SITE_URL
```

> Script mới **không bao giờ** dùng `AGENT_PRIVATE_KEY` (ví MetaMask chính). Muốn nhận phí x402 bằng USDC trên Ethereum Sepolia thì tạo ví riêng, đặt `FACILITATOR_PRIVATE_KEY`; nếu không, bản public chỉ nhận phí bằng USDC trên Solana devnet.

## 3. Đã có sẵn cho môi trường public

| | |
|---|---|
| Hợp đồng dùng chung | `lib/deployment.json` được build kèm app; người dùng không thấy màn "Contracts are not deployed" |
| Không cần ví để dùng thử | Kiểm tra token, đọc rủi ro và giá đều miễn phí |
| Chống lạm dụng API miễn phí | Giới hạn 60 request/phút mỗi IP (đổi bằng `FREE_API_LIMIT_PER_MIN`); API trả phí x402 không giới hạn |
| Airdrop tự phục vụ | Ai cũng tạo được round; người bốc thăm trả khoảng 0,003 Sepolia ETH, chuyển thẳng vào VRF subscription |
| Hết ETH | App báo rõ "Not enough Sepolia ETH" kèm link faucet |
| API `/api/dev/deployment` | Chỉ chạy trên localhost, tắt ở production |

## Cách nhanh để demo (không cần Vercel)

Máy bạn đã có ngrok:
```bash
npm run build && npm start
ngrok http 3000                  # tạo link https tạm thời, hết hiệu lực khi tắt máy
```
