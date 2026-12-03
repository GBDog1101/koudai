import type { Metadata } from "next";
import { Bullets, LegalDoc, Section } from "@/components/LegalDoc";
import { CONTACT_EMAIL, DATA_REGION, OPERATOR } from "@/lib/legal";

export const metadata: Metadata = { title: "隱私權政策 · Pokodai 口袋" };

// Written to cover the notice items of Taiwan's 個人資料保護法 §8 and the rights in §3,
// based on what the app actually does. Keep it in step with the app when features change.
export default function PrivacyPage() {
  const mail = (
    <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
      {CONTACT_EMAIL}
    </a>
  );

  return (
    <LegalDoc title="隱私權政策">
      <p>
        Pokodai 口袋(以下稱「口袋」)是一個和朋友分享、排名吃過和去過的地方的服務,由 {OPERATOR}(以下稱「我們」)經營。
        這份政策說明我們收集哪些個人資料、為什麼收集、誰看得到,以及你有哪些權利。
      </p>

      <Section title="1. 我們收集哪些資料">
        <Bullets
          items={[
            <>
              <b>Google 帳號資料:</b>你用 Google 登入時,我們會取得你的姓名、email 和大頭貼。我們拿不到你的 Google 密碼。
            </>,
            <>
              <b>個人檔案:</b>你設定的顯示名稱和帳號名稱(@)。
            </>,
            <>
              <b>你記錄的內容:</b>地方、細項、評級(S/A/B/C/D)、排名、造訪日期、筆記、照片、標記一起去的朋友、點的菜、標籤。
            </>,
            <>
              <b>社交互動:</b>你追蹤的人、留言、表情回應、問朋友的問題和回答、清單和共同編輯者、分享連結。
            </>,
            <>
              <b>位置:</b>只有在你按下定位按鈕時才會讀取,用來把地圖移到你附近、搜尋附近的地方。位置不會存到我們的資料庫。
            </>,
            <>
              <b>裝置上的設定:</b>例如評級標籤樣式、上次選的可見範圍,只存在你的瀏覽器裡。
            </>,
          ]}
        />
        <p>我們不收集你的通訊錄、不放廣告、不使用追蹤或分析工具,也不會販售你的資料。Cookie 只用來維持你的登入狀態。</p>
      </Section>

      <Section title="2. 為什麼收集">
        <Bullets
          items={[
            "讓你登入、建立帳號,並保存你的記錄和排名。",
            "依照你的設定,把你的地方和評級顯示給朋友、清單共同編輯者,或拿到你分享連結的人。",
            "通知你朋友的回應、留言和問題。",
            "維護服務安全、處理檢舉、修正錯誤。",
          ]}
        />
        <p>我們只在上述目的範圍內使用你的資料。</p>
      </Section>

      <Section title="3. 誰看得到你的資料">
        <Bullets
          items={[
            <>
              <b>只有你自己:</b>記錄時預設是「只有你自己看得到」,私人筆記永遠只有你看得到。
            </>,
            <>
              <b>朋友:</b>你設成「朋友可以看到」的地方,會讓互相追蹤的朋友在動態、地圖和推薦中看到,包括評級、公開筆記和照片。
            </>,
            <>
              <b>被你標記的朋友:</b>會看到你標記他們一起去的那次造訪。被標記的人可以隨時在「通知」或那次造訪上移除自己的標記。
            </>,
            <>
              <b>拿到分享連結的人:</b>你建立的排名或清單分享連結,任何拿到連結的人都能打開,不需要帳號。排名連結預設只顯示朋友可見的地方;你可以隨時停止分享。
            </>,
          ]}
        />
      </Section>

      <Section title="4. 幫我們處理資料的服務">
        <p>為了提供服務,你的資料會由以下廠商代為儲存或處理。它們只依我們的指示處理資料:</p>
        <Bullets
          items={[
            <>
              <b>Supabase:</b>資料庫、登入和照片儲存。資料存放在 {DATA_REGION} 的資料中心。
            </>,
            <>
              <b>Vercel:</b>網站主機。
            </>,
            <>
              <b>MapTiler:</b>地圖和地點搜尋。搜尋時會傳送你輸入的文字,以及你按定位時的大概位置。
            </>,
            <>
              <b>Google:</b>登入。
            </>,
          ]}
        />
        <p>這些廠商的伺服器在台灣以外,因此你的資料會被傳送到境外儲存和處理。</p>
      </Section>

      <Section title="5. 保存多久">
        <p>
          只要你的帳號還在,我們就會保存你的資料,讓你隨時看得到自己的記錄。你刪除某筆記錄或照片時,它會從服務中移除。
          你可以隨時在「我的 → 你的資料 → 刪除帳號」自己刪除帳號,你的帳號和內容(包括照片)會立刻刪除,無法復原。
          你新增到地圖上的地方、你新增的細項,以及你加進朋友清單的地方會保留,但不再顯示你的名字。
          如果你改用寫信要求刪除,我們會在 30 天內處理。
        </p>
      </Section>

      <Section title="6. 你的權利">
        <p>依照個人資料保護法第 3 條,你可以隨時要求:</p>
        <Bullets
          items={[
            "查詢或閱覽你的個人資料",
            "取得你的資料複本",
            "補充或更正你的資料",
            "停止收集、處理或利用你的資料",
            "刪除你的資料或帳號",
          ]}
        />
        <p>
          你可以在「我的 → 你的資料」自己下載所有資料的複本,或刪除帳號。其他要求,或想用寫信的方式,請寫信到 {mail} 提出。查詢和閱覽的要求我們會在 15 天內處理,更正、停止使用和刪除的要求在 30 天內處理。
          為了保護你,我們可能會請你用註冊的 Google 帳號 email 寄信,以確認是本人。
        </p>
        <p>你可以選擇不提供個人資料,但沒有 Google 帳號資料就無法登入和使用口袋。</p>
      </Section>

      <Section title="7. 安全">
        <p>
          我們用資料庫權限規則確保每個人只能讀到被允許看的資料,照片存放在不公開的空間,只用有時效的連結顯示。
          如果發生資料外洩,我們會盡快通知受影響的使用者。
        </p>
      </Section>

      <Section title="8. 未成年人">
        <p>未滿 18 歲的使用者,請在法定代理人(例如父母)同意下使用口袋。</p>
      </Section>

      <Section title="9. 政策更新">
        <p>這份政策更新時,我們會修改上方的「最後更新」日期;重大變更會在 App 內通知你。</p>
      </Section>

      <Section title="10. 聯絡我們">
        <p>
          {OPERATOR}:{mail}
        </p>
      </Section>
    </LegalDoc>
  );
}
