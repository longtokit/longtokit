"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "vi" | "en";

/** UI strings. Keys are stable identifiers; add both languages together. */
const DICT = {
  // nav
  "nav.radar": { en: "Rug Radar", vi: "Rug Radar" },
  "nav.oracle": { en: "Oracle", vi: "Oracle" },
  "nav.guard": { en: "RugGuard", vi: "RugGuard" },
  "nav.sanity": { en: "Price check", vi: "Kiểm tra giá" },
  "nav.airdrop": { en: "Airdrop", vi: "Airdrop" },
  "nav.api": { en: "Agent API", vi: "Agent API" },
  "nav.watchlist": { en: "Watchlist", vi: "Theo dõi" },
  "nav.setup": { en: "Setup", vi: "Cài đặt" },
  "wallet.connect": { en: "Connect wallet", vi: "Kết nối ví" },
  "wallet.connecting": { en: "Connecting…", vi: "Đang kết nối…" },
  "wallet.switch": { en: "Switch to Sepolia", vi: "Chuyển sang Sepolia" },
  "footer.tagline": {
    en: "Safety rails for AI agents on long-tail tokens. Verified by Chainlink CRE, enforced on Ethereum Sepolia.",
    vi: "Lan can an toàn cho AI agent khi giao dịch token long-tail. Xác minh bằng Chainlink CRE, thực thi trên Ethereum Sepolia.",
  },
  "footer.data": { en: "Data provided by", vi: "Dữ liệu cung cấp bởi" },

  // home
  "home.eyebrow": { en: "LongToKit · CoinGecko · Chainlink CRE · Sepolia", vi: "LongToKit · CoinGecko · Chainlink CRE · Sepolia" },
  "home.title": { en: "Let AI agents trade the long tail, without buying the rug.", vi: "Để AI agent giao dịch token nhỏ mà không mua phải rug." },
  "home.lead": {
    en: "Millions of small tokens have no oracle. LongToKit reads them from CoinGecko, verifies them with a Chainlink CRE workflow and enforces the result onchain before an agent's swap goes through.",
    vi: "Hàng triệu token nhỏ không có oracle. LongToKit đọc dữ liệu từ CoinGecko, xác minh bằng workflow Chainlink CRE và thực thi kết quả ngay trên chain trước khi lệnh swap của agent được chạy.",
  },
  "home.cta.check": { en: "Check a token", vi: "Kiểm tra token" },
  "home.cta.radar": { en: "Open Rug Radar", vi: "Mở Rug Radar" },
  "home.stat.tokens": { en: "Tokens on oracle", vi: "Token trên oracle" },
  "home.stat.blocked": { en: "Blocked by RugGuard", vi: "Bị RugGuard chặn" },
  "home.stat.blocked.s": { en: "tokens agents can't buy", vi: "token agent không mua được" },
  "home.stat.rounds": { en: "Airdrop rounds", vi: "Vòng airdrop" },
  "home.stat.rounds.s": { en: "drawn by Chainlink VRF", vi: "bốc thăm bằng Chainlink VRF" },
  "home.stat.eth.s": { en: "live Data Feed", vi: "Data Feed trực tiếp" },
  "home.how": { en: "How it works", vi: "Cách hoạt động" },
  "home.how.title": { en: "Chainlink-backed rails, one kit.", vi: "Các lớp bảo vệ có Chainlink, trong một bộ công cụ." },
  "home.try": { en: "Try it", vi: "Dùng thử" },
  "home.try.title": { en: "Would an agent be allowed to buy this?", vi: "Agent có được phép mua token này không?" },
  "home.try.sub": {
    en: "Pick Base or Solana, then a trending token, a fresh launch, or paste any address (0x… or a Solana mint). Live CoinGecko data. No wallet needed.",
    vi: "Chọn Base hoặc Solana, rồi chọn token đang trending, token vừa ra mắt, hoặc dán địa chỉ bất kỳ (0x… hoặc mint Solana). Dữ liệu CoinGecko theo thời gian thực. Không cần ví.",
  },
  "home.flow.eyebrow": { en: "Orchestration layer", vi: "Lớp điều phối" },
  "home.flow.title": { en: "The oracle is a Chainlink CRE workflow.", vi: "Oracle là một workflow Chainlink CRE." },
  "home.flow.sub": {
    en: "No single server decides a token's price or risk. Every node fetches CoinGecko on its own, fields are aggregated by median, and only a DON-signed report can update the contract that RugGuard reads.",
    vi: "Không một máy chủ nào tự quyết giá hay rủi ro của token. Mỗi node tự lấy dữ liệu CoinGecko, các trường được lấy trung vị, và chỉ báo cáo có chữ ký của DON mới cập nhật được hợp đồng mà RugGuard đọc.",
  },
  "mod.oracle": { en: "A Chainlink CRE workflow turns CoinGecko onchain data into a consensus price and risk score onchain.", vi: "Workflow Chainlink CRE biến dữ liệu onchain của CoinGecko thành giá và điểm rủi ro đã đồng thuận, lưu trên chain." },
  "mod.guard": { en: "Agents swap through the guard. Honeypots, illiquid or risky tokens revert before money moves.", vi: "Agent swap qua guard. Honeypot, token kém thanh khoản hoặc rủi ro cao bị chặn trước khi tiền di chuyển." },
  "mod.sanity": { en: "CoinGecko price vs pool price × Chainlink ETH/USD. If the two disagree, the price is not used.", vi: "So giá CoinGecko với giá pool × Chainlink ETH/USD. Nếu hai giá lệch nhau, giá đó không được dùng." },
  "mod.airdrop": { en: "Winners from real buyers, drawn by Chainlink VRF. Nobody can pick them.", vi: "Người thắng chọn từ người mua thật, bốc thăm bằng Chainlink VRF. Không ai chọn được." },
  "mod.api": { en: "Every check is an API agents pay per call in USDC with x402. No account, no API key.", vi: "Mọi phép kiểm tra là API mà agent trả theo lần bằng USDC qua x402. Không tài khoản, không API key." },
  "mod.radar": { en: "New pools on Base and Solana, scored automatically. See what is dangerous today without knowing an address.", vi: "Pool mới trên Base và Solana được chấm điểm tự động. Biết hôm nay token nào nguy hiểm mà không cần địa chỉ." },

  // analysis
  "an.decisionFor": { en: "Agent decision for", vi: "Quyết định của agent cho" },
  "an.safe": { en: "Safe to trade", vi: "An toàn để giao dịch" },
  "an.unsafe": { en: "Do not trade", vi: "Không nên giao dịch" },
  "an.guardPass": { en: "RugGuard will let the swap through", vi: "RugGuard sẽ cho lệnh swap đi qua" },
  "an.risk": { en: "risk", vi: "rủi ro" },
  "an.gap": { en: "price paths differ by", vi: "hai nguồn giá lệch" },
  "an.data": { en: "Data", vi: "Dữ liệu" },
  "an.riskTitle": { en: "Risk · CRE oracle model", vi: "Rủi ro · mô hình oracle CRE" },
  "an.priceTitle": { en: "Price check · Chainlink Data Feed", vi: "Kiểm tra giá · Chainlink Data Feed" },
  "an.noFlags": { en: "No red flags", vi: "Không có cờ đỏ" },
  "an.price": { en: "Price", vi: "Giá" },
  "an.liqVol": { en: "Liquidity · 24h volume", vi: "Thanh khoản · khối lượng 24h" },
  "an.buysSells": { en: "Buys / sells (24h)", vi: "Mua / bán (24h)" },
  "an.holders": { en: "Holders · top-10 share", vi: "Holder · top 10 nắm giữ" },
  "an.gt": { en: "GT score", vi: "Điểm GT" },
  "an.age": { en: "Pool age", vi: "Tuổi pool" },
  "an.days": { en: "days", vi: "ngày" },
  "an.cgPrice": { en: "CoinGecko price", vi: "Giá CoinGecko" },
  "an.poolPrice": { en: "Pool price × Chainlink ETH/USD", vi: "Giá pool × Chainlink ETH/USD" },
  "an.gapLabel": { en: "gap", vi: "chênh lệch" },
  "an.gapNote": { en: "A gap above 3% means the pool is being pushed around, or a data source is wrong.", vi: "Lệch trên 3% nghĩa là pool đang bị thao túng, hoặc một nguồn dữ liệu bị sai." },
  "an.notEth": { en: "This network does not use ETH as its native coin, so this check does not apply.", vi: "Mạng này không dùng ETH làm coin gốc nên phép kiểm tra này không áp dụng." },
  "an.whyTitle": { en: "Why this verdict", vi: "Vì sao có kết luận này" },
  "an.analyzing": { en: "Analyzing…", vi: "Đang phân tích…" },
  "an.openPage": { en: "Full report & share", vi: "Báo cáo đầy đủ & chia sẻ" },

  // picker
  "home.solNote": { en: "Solana: CoinGecko data + the mint account onchain (mint/freeze authority, Token-2022 extensions).", vi: "Solana: dữ liệu CoinGecko + tài khoản mint trên chain (mint/freeze authority, extension Token-2022)." },
  "pick.popular": { en: "Popular", vi: "Phổ biến" },
  "pick.trending": { en: "Trending now", vi: "Đang trending" },
  "pick.new": { en: "Just launched (risky)", vi: "Vừa ra mắt (rủi ro)" },
  "pick.demo": { en: "Demo tokens", vi: "Token demo" },
  "pick.paste": { en: "…or paste a token address (0x… or Solana mint)", vi: "…hoặc dán địa chỉ token (0x… hoặc mint Solana)" },
  "pick.check": { en: "Check", vi: "Kiểm tra" },
  "pick.loading": { en: "Loading tokens…", vi: "Đang tải token…" },

  // token page
  "tok.share": { en: "Share", vi: "Chia sẻ" },
  "tok.copy": { en: "Copy link", vi: "Sao chép link" },
  "tok.copied": { en: "Copied!", vi: "Đã sao chép!" },
  "tok.watch": { en: "Watch", vi: "Theo dõi" },
  "tok.watching": { en: "Watching", vi: "Đang theo dõi" },
  "tok.history": { en: "Risk history (onchain)", vi: "Lịch sử rủi ro (onchain)" },
  "tok.historySub": { en: "Every LongToOracle update for this token in the last 7 days.", vi: "Mọi lần LongToOracle cập nhật token này trong 7 ngày qua." },
  "tok.noHistory": { en: "Not on the oracle yet. It appears here after the next oracle update.", vi: "Token chưa có trên oracle. Lịch sử sẽ hiện sau lần cập nhật oracle tiếp theo." },
  "tok.onchain": { en: "Onchain verdict", vi: "Kết luận onchain" },
  "tok.disclaimer": { en: "Automated analysis, not investment advice.", vi: "Phân tích tự động, không phải lời khuyên đầu tư." },

  // radar
  "radar.eyebrow": { en: "Live · Base & Solana", vi: "Trực tiếp · Base & Solana" },
  "radar.title": { en: "Rug Radar", vi: "Rug Radar" },
  "radar.sub": {
    en: "New and trending tokens, scored with the same model RugGuard enforces. On Solana and Base, a batch of 100 tokens per network is re-scored every 4 hours (6 a day) and shared with the challenges and the agent API.",
    vi: "Token mới và đang trending, chấm bằng cùng mô hình RugGuard áp dụng. Trên Solana và Base, mỗi 4 giờ (6 lần/ngày) mỗi mạng có một lượt 100 token được chấm lại và dùng chung cho các challenge và API của agent.",
  },
  "radar.scanned": { en: "Scanned", vi: "Đã quét" },
  "radar.blocked": { en: "Would be blocked", vi: "Sẽ bị chặn" },
  "radar.caution": { en: "Caution", vi: "Cần thận trọng" },
  "radar.safe": { en: "Safe", vi: "An toàn" },
  "radar.new": { en: "Just launched", vi: "Vừa ra mắt" },
  "radar.trending": { en: "Trending", vi: "Đang trending" },
  "radar.all": { en: "All", vi: "Tất cả" },
  "radar.col.token": { en: "Token", vi: "Token" },
  "radar.col.age": { en: "Age", vi: "Tuổi" },
  "radar.col.liq": { en: "Liquidity", vi: "Thanh khoản" },
  "radar.col.risk": { en: "Risk", vi: "Rủi ro" },
  "radar.col.why": { en: "Main reason", vi: "Lý do chính" },
  "radar.updated": { en: "Updated", vi: "Cập nhật" },
  "radar.empty": { en: "Scanning…", vi: "Đang quét…" },

  // watchlist
  "wl.title": { en: "Your watchlist", vi: "Danh sách theo dõi" },
  "wl.sub": {
    en: "Tokens you watch are re-checked every time you open this page. Anything that changed since your last visit is highlighted. Saved in this browser; sign in with Phantom to sync it and get Telegram alerts.",
    vi: "Token bạn theo dõi được kiểm tra lại mỗi lần mở trang này. Mọi thay đổi kể từ lần ghé trước được làm nổi bật. Lưu trong trình duyệt; đăng nhập Phantom để đồng bộ và nhận cảnh báo Telegram.",
  },
  "wl.empty": { en: "Nothing yet. Add a token above, or press ☆ next to any token in Radar, Oracle, RugGuard, Price check or the analyzer.", vi: "Chưa có gì. Thêm token ở ô phía trên, hoặc bấm ☆ cạnh token bất kỳ ở Rug Radar, Oracle, RugGuard, Kiểm tra giá hay ô phân tích." },
  "wl.addHint": { en: "Add to watchlist", vi: "Thêm vào danh sách theo dõi" },
  "wl.removeHint": { en: "Remove from watchlist", vi: "Bỏ khỏi danh sách theo dõi" },
  "wl.toastAdded": { en: "added to your watchlist.", vi: "đã được thêm vào danh sách theo dõi." },
  "wl.toastRemoved": { en: "removed from your watchlist.", vi: "đã được bỏ khỏi danh sách theo dõi." },
  "wl.view": { en: "View list", vi: "Xem danh sách" },
  "wl.addTitle": { en: "Add a token", vi: "Thêm token" },
  "wl.addPh": { en: "Paste a Base address (0x…), a Solana mint, or network:address", vi: "Dán địa chỉ Base (0x…), mint Solana, hoặc network:địa_chỉ" },
  "wl.addBtn": { en: "Add", vi: "Thêm" },
  "wl.invalid": { en: "Not a valid token address (Base: 0x + 40 hex; Solana: base58 mint).", vi: "Địa chỉ không hợp lệ (Base: 0x + 40 ký tự hex; Solana: mint base58)." },
  "wl.exists": { en: "Already on your list.", vi: "Token này đã có trong danh sách." },
  "wl.quick": { en: "Quick add", vi: "Thêm nhanh" },
  "wl.recheck": { en: "Re-check all", vi: "Kiểm tra lại tất cả" },
  "wl.changed": { en: "Changed", vi: "Có thay đổi" },
  "wl.same": { en: "No change", vi: "Không đổi" },
  "wl.remove": { en: "Remove", vi: "Bỏ" },
  "wl.since": { en: "since your last visit", vi: "kể từ lần ghé trước" },
  "wl.alerts": { en: "changed since your last visit", vi: "có thay đổi kể từ lần ghé trước" },
} as const;

export type TKey = keyof typeof DICT;

/** Plain-language explanation of each risk flag. */
export const FLAGS: Record<string, { en: [string, string]; vi: [string, string] }> = {
  HONEYPOT: { en: ["Honeypot: holders cannot sell", "The contract lets people buy but blocks selling. Money that goes in cannot come out."], vi: ["Honeypot: không bán được", "Hợp đồng cho mua nhưng chặn bán. Tiền vào rồi không rút ra được."] },
  NO_SELLS: { en: ["Many buys, zero sells in 24h", "Dozens of buyers and nobody managed to sell: a classic honeypot signature."], vi: ["Nhiều lệnh mua, không lệnh bán nào trong 24h", "Rất nhiều người mua mà không ai bán được: dấu hiệu honeypot điển hình."] },
  LOW_LIQUIDITY: { en: ["Liquidity under $50k", "A small pool: one large sale can crash the price, and the creator can pull it easily."], vi: ["Thanh khoản dưới $50k", "Pool nhỏ: một lệnh bán lớn có thể làm sập giá, và người tạo dễ rút thanh khoản."] },
  WHALE_CONCENTRATION: { en: ["Top 10 wallets hold over 50%", "A few wallets can dump on everyone else at any time."], vi: ["Top 10 ví nắm hơn 50%", "Vài ví có thể xả hàng lên đầu mọi người bất cứ lúc nào."] },
  MINT_AUTHORITY: { en: ["Owner can mint more tokens", "New supply can be printed and sold, diluting holders."], vi: ["Chủ có thể in thêm token", "Có thể in thêm token và bán ra, làm loãng phần của người nắm giữ."] },
  LOW_GT_SCORE: { en: ["Low GeckoTerminal trust score", "CoinGecko's own quality score for this token is low."], vi: ["Điểm tin cậy GeckoTerminal thấp", "Điểm chất lượng do chính CoinGecko chấm cho token này thấp."] },
  PRICE_CRASH: { en: ["Price down over 50% in 24h", "The price already collapsed; often after a dump or a rug."], vi: ["Giá giảm hơn 50% trong 24h", "Giá đã sụp; thường xảy ra sau một đợt xả hàng hoặc rug."] },
  NEW_POOL: { en: ["Pool younger than 3 days", "Most rugs happen in the first days of a token's life."], vi: ["Pool chưa đầy 3 ngày tuổi", "Phần lớn vụ rug xảy ra trong những ngày đầu của token."] },
  FEW_HOLDERS: { en: ["Fewer than 200 holders", "Very few real owners; easy to manipulate."], vi: ["Dưới 200 holder", "Rất ít người nắm giữ thật; dễ bị thao túng."] },
  WASH_TRADING: { en: ["Volume over 10× liquidity", "Trading volume is suspiciously large for the pool size: likely fake activity."], vi: ["Khối lượng gấp hơn 10 lần thanh khoản", "Khối lượng giao dịch lớn bất thường so với pool: nhiều khả năng là giao dịch giả."] },
  FREEZE_AUTHORITY: { en: ["Issuer can freeze your tokens", "The mint still has a freeze authority: it can freeze any holder's account so the tokens can no longer be sold. The Solana version of a honeypot switch."], vi: ["Bên phát hành có thể đóng băng token của bạn", "Mint vẫn còn freeze authority: có thể đóng băng tài khoản của bất kỳ người nắm giữ nào để token không bán được nữa. Phiên bản Solana của công tắc honeypot."] },
  PERMANENT_DELEGATE: { en: ["Someone can take tokens from any wallet", "Token-2022 permanent delegate: one address can transfer or burn tokens out of every holder's account."], vi: ["Có người rút được token khỏi mọi ví", "Token-2022 permanent delegate: một địa chỉ có thể chuyển hoặc đốt token trong tài khoản của mọi người nắm giữ."] },
  TRANSFER_FEE_HIGH: { en: ["High transfer fee (5% or more)", "Token-2022 transfer fee: part of every transfer, including your sell, is withheld."], vi: ["Phí chuyển cao (từ 5%)", "Phí chuyển của Token-2022: mỗi lần chuyển, kể cả khi bạn bán, đều bị giữ lại một phần."] },
  TRANSFER_HOOK: { en: ["Custom code runs on every transfer", "Token-2022 transfer hook: a program chosen by the issuer can make transfers (and sells) fail."], vi: ["Có code riêng chạy mỗi lần chuyển", "Token-2022 transfer hook: chương trình do bên phát hành chọn có thể làm lệnh chuyển (và lệnh bán) thất bại."] },
  DEFAULT_FROZEN: { en: ["New holders start frozen", "Token-2022 default account state is frozen: buyers cannot move what they bought until the issuer unfreezes them."], vi: ["Người mua mới bị đóng băng sẵn", "Token-2022 đặt trạng thái mặc định là đóng băng: người mua không chuyển được token đã mua cho tới khi bên phát hành mở khoá."] },
  RUGCHECK_DANGER: { en: ["RugCheck: high risk", "RugCheck marks this token as rugged or scores it 80+/100 (higher = riskier). Independent second opinion."], vi: ["RugCheck: rủi ro cao", "RugCheck đánh dấu token đã rug hoặc chấm 80+/100 (cao = rủi ro hơn). Ý kiến thứ hai độc lập."] },
  JUP_SUSPICIOUS: { en: ["Jupiter: flagged suspicious", "Jupiter's token audit marks this token as suspicious."], vi: ["Jupiter: gắn cờ đáng ngờ", "Kiểm tra token của Jupiter đánh dấu token này là đáng ngờ."] },
  NOT_VERIFIED_JUP: { en: ["Not verified on Jupiter", "Not on Jupiter's verified list. Common for new tokens: a weak signal on its own."], vi: ["Chưa xác minh trên Jupiter", "Không nằm trong danh sách xác minh của Jupiter. Thường gặp với token mới: tự nó là tín hiệu yếu."] },
  HONEYPOT_UNKNOWN: { en: ["Honeypot status unknown", "CoinGecko could not confirm whether selling works."], vi: ["Chưa rõ có phải honeypot", "CoinGecko chưa xác nhận được token có bán được hay không."] },
};

export type Bi = { en: string; vi: string };
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: TKey) => string; L: (b: Bi) => string; flag: (f: string) => string; flagWhy: (f: string) => string };
const I18n = createContext<Ctx>({ lang: "vi", setLang: () => {}, t: (k) => DICT[k].vi, L: (b) => b.vi, flag: (f) => f, flagWhy: () => "" });
const KEY = "longtail.lang";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("vi");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY) as Lang | null;
      if (saved === "vi" || saved === "en") setLangState(saved);
      else if (!navigator.language.toLowerCase().startsWith("vi")) setLangState("en");
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* ignore */
    }
  }, []);
  const t = useCallback((k: TKey) => DICT[k]?.[lang] ?? String(k), [lang]);
  const L = useCallback((b: Bi) => b[lang], [lang]);
  const flag = useCallback((f: string) => FLAGS[f]?.[lang][0] ?? f, [lang]);
  const flagWhy = useCallback((f: string) => FLAGS[f]?.[lang][1] ?? "", [lang]);
  return <I18n.Provider value={{ lang, setLang, t, L, flag, flagWhy }}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);

export function LangToggle({ dark }: { dark?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div className={`lang${dark ? " dark" : ""}`} role="group" aria-label="Language">
      {(["vi", "en"] as const).map((l) => (
        <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
