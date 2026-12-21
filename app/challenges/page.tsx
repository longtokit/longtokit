"use client";
// Challenges hub: the live game up top, the rest of the line-up below (docs/challenges/01).
import Link from "next/link";
import { ArrowRight, Bug, Crosshair, Flame, Scale, ShoppingBasket, Swords, Trophy } from "lucide-react";
import { useI18n, type Bi } from "@/components/i18n";
import { Page, PageHead } from "@/components/ui";

const NEXT: { icon: typeof Bug; title: Bi; text: Bi; when: Bi; href?: string }[] = [
  {
    icon: Bug,
    title: { en: "Break the Scorer", vi: "Break the Scorer" },
    text: { en: "Find a token LongToKit scored wrong (SAFE that rugged, or a hidden trap) and earn a bounty.", vi: "Tìm token LongToKit chấm sai (SAFE nhưng rug, hoặc bẫy ẩn) để nhận thưởng." },
    when: { en: "Next", vi: "Sắp tới" },
  },
  {
    icon: Flame,
    title: { en: "Streak & Saved", vi: "Streak & Saved" },
    text: { en: "Daily check streaks and a share card each time an alert warned you before a rug.", vi: "Chuỗi ngày kiểm tra và thẻ chia sẻ mỗi khi cảnh báo đến trước lúc token sập." },
    when: { en: "Planned", vi: "Dự kiến" },
  },
  {
    icon: ShoppingBasket,
    title: { en: "Clean Basket", vi: "Rổ Token Sạch" },
    text: { en: "Build a paper basket of 5 tokens you think stay healthy for 30 days. Scored on health, not price.", vi: "Dựng rổ giấy 5 token bạn tin còn khỏe sau 30 ngày. Chấm theo sức khỏe, không theo giá." },
    when: { en: "Planned", vi: "Dự kiến" },
  },
];

export default function ChallengesPage() {
  const { L } = useI18n();
  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Play", vi: "Chơi" })}
        title={L({ en: "Challenges", vi: "Challenges" })}
        sub={L({ en: "Games about token risk, not price. No entry fee, nothing to buy; every call helps measure how good the risk model really is.", vi: "Các trò chơi về rủi ro token, không về giá. Không phí tham gia, không phải mua gì; mỗi lượt chơi giúp đo mô hình rủi ro tốt đến đâu." })}
      />

      <Link href="/challenges/rug-hunter" className="rh-hero mt">
        <div className="rh-hero-l">
          <span className="rh-live"><span className="rh-pulse" /> {L({ en: "Live · Season 1", vi: "Đang diễn ra · Mùa 1" })}</span>
          <h2><Crosshair size={26} /> Rug Hunter Weekly</h2>
          <p>{L({ en: "Call RUG or LIVE on brand-new tokens. Seven days later the liquidity check scores you. Beat the model: +10.", vi: "Đoán RUG hay SỐNG cho token vừa ra lò. 7 ngày sau, phép đo thanh khoản chấm điểm. Thắng mô hình: +10." })}</p>
        </div>
        <span className="btn lg white">{L({ en: "Play now", vi: "Chơi ngay" })} <ArrowRight size={16} /></span>
      </Link>

      <Link href="/leaderboard" className="hall-cta mt">
        <span><Trophy size={20} className="t" style={{ verticalAlign: -4 }} /> <b>Hall of Hunters</b> · {L({ en: "one weekly leaderboard for every challenge, humans and agents together", vi: "một bảng xếp hạng tuần cho mọi challenge, người và agent cùng đua" })}</span>
        <span className="btn sm white">{L({ en: "See who's on top", vi: "Xem ai đang dẫn đầu" })} <ArrowRight size={14} /></span>
      </Link>

      <Link href="/challenges/agent-arena" className="card arena-card mt">
        <div className="card-head">
          <div className="icon"><Swords size={18} /></div>
          <span className="badge info">{L({ en: "For builders · registration open", vi: "Dành cho dev · đang mở đăng ký" })}</span>
        </div>
        <h3>Agent Arena</h3>
        <p>{L({ en: "Build an agent that checks every token with LongToKit before it trades. Ranked on real paid usage (50) plus a judges' review (50).", vi: "Xây agent kiểm tra mọi token bằng LongToKit trước khi giao dịch. Xếp hạng theo lượt dùng trả phí thật (50) cộng điểm giám khảo (50)." })}</p>
        <span className="link row mt" style={{ gap: 6 }}>{L({ en: "Register a team", vi: "Đăng ký đội" })} <ArrowRight size={14} /></span>
      </Link>

      <Link href="/challenges/rug-duel" className="card arena-card duel-card mt">
        <div className="card-head">
          <div className="icon"><Scale size={18} /></div>
          <span className="badge info">{L({ en: "Humans vs Agents · seasons", vi: "Người vs Agent · theo mùa" })}</span>
        </div>
        <h3>Rug Duel</h3>
        <p>{L({ en: "People and AI agents call the same new tokens with the same limits, and the LongToKit model plays too. Seasons 1, 2, 3 run through the year.", vi: "Người và agent AI cùng đoán trên cùng token mới với cùng giới hạn, mô hình LongToKit cũng chơi. Season 1, 2, 3 diễn ra trong năm." })}</p>
        <span className="link row mt" style={{ gap: 6 }}>{L({ en: "Join the duel", vi: "Vào đấu" })} <ArrowRight size={14} /></span>
      </Link>

      <div className="grid mt-l" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {NEXT.map((c) => (
          <div key={c.title.en} className="card rh-soon">
            <div className="card-head">
              <div className="icon"><c.icon size={18} /></div>
              <span className="badge mute">{L(c.when)}</span>
            </div>
            <h3>{L(c.title)}</h3>
            <p>{L(c.text)}</p>
          </div>
        ))}
      </div>
    </Page>
  );
}
