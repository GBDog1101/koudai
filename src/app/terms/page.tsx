import type { Metadata } from "next";
import Link from "next/link";
import { Bullets, LegalDoc, Section } from "@/components/LegalDoc";
import { CONTACT_EMAIL, OPERATOR } from "@/lib/legal";

export const metadata: Metadata = { title: "服務條款 · Pokodai 口袋" };

export default function TermsPage() {
  return (
    <LegalDoc title="服務條款">
      <p>
        歡迎使用 Pokodai 口袋(以下稱「口袋」)。口袋由 {OPERATOR}(以下稱「我們」)經營。登入或使用口袋,就表示你同意這份服務條款和
        <Link href="/privacy" className="underline">
          隱私權政策
        </Link>
        。
      </p>

      <Section title="1. 服務內容">
        <p>
          口袋讓你記錄去過的地方、用評級排名,並和朋友分享。口袋目前是免費的測試版(beta),功能可能隨時調整、暫停或停止,
          我們會盡量事先通知。
        </p>
      </Section>

      <Section title="2. 帳號">
        <Bullets
          items={[
            "你需要用自己的 Google 帳號登入,並負責保管帳號安全。",
            "請使用真實、不冒充他人的顯示名稱和帳號名稱。",
            "未滿 18 歲請在法定代理人同意下使用。",
          ]}
        />
      </Section>

      <Section title="3. 你的內容">
        <p>
          你記錄的評級、筆記、照片和留言仍然屬於你。為了提供服務,你授權我們在你選擇的範圍內(只有自己、朋友、或分享連結)
          儲存和顯示這些內容。你刪除內容或帳號後,這項授權就結束。
        </p>
      </Section>

      <Section title="4. 使用規則">
        <p>使用口袋時,請不要:</p>
        <Bullets
          items={[
            "發布不實的評價,或以不實內容詆毀店家或他人的名譽。",
            "公開他人的個人資料(例如電話、住址),或未經同意發布可辨識他人的照片。",
            "上傳你沒有權利使用的照片或內容。",
            "發布違法、騷擾、仇恨、色情或暴力的內容。",
            "收受店家或他人的報酬卻不揭露就發布評價。",
            "干擾服務運作、嘗試存取別人的資料,或用程式大量抓取資料。",
          ]}
        />
        <p>
          評級和筆記是你個人的意見。請根據自己的真實經驗分享。
        </p>
      </Section>

      <Section title="5. 我們可以採取的措施">
        <p>
          如果內容或帳號違反這份條款或法律,或我們收到合理的檢舉,我們可以移除該內容,或暫停、終止該帳號。
          如果你認為某則內容侵害你的權利,請寫信到{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
            {CONTACT_EMAIL}
          </a>
          。
        </p>
      </Section>

      <Section title="6. 地點資訊">
        <p>
          地圖和地點資料來自第三方(MapTiler、OpenStreetMap 等),可能有錯誤或過時。營業時間、地址等資訊請以店家公告為準。
          朋友的評級僅供參考,不代表我們的意見。
        </p>
      </Section>

      <Section title="7. 免責">
        <p>
          口袋依「現狀」提供。在法律允許的範圍內,我們不保證服務不中斷或沒有錯誤,也不對你依據服務內容做出的決定負責。
          我們會盡力保存你的資料,但仍建議你自行保留重要內容。
        </p>
      </Section>

      <Section title="8. 停止使用">
        <p>你可以隨時停止使用口袋,並寫信要求刪除帳號和所有資料。</p>
      </Section>

      <Section title="9. 條款更新">
        <p>條款更新時,我們會修改上方的「最後更新」日期;重大變更會在 App 內通知你。更新後繼續使用,就表示你同意新的條款。</p>
      </Section>

      <Section title="10. 準據法">
        <p>這份條款以中華民國(台灣)法律為準據法。如有爭議,以臺灣臺北地方法院為第一審管轄法院,但法律另有規定者從其規定。</p>
      </Section>
    </LegalDoc>
  );
}
