export default function Privacy() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="mb-10">
          <h1 className="text-3xl font-bold mb-2">隱私權政策</h1>
          <p className="text-muted-foreground text-sm">最後更新日期：2026 年 4 月 23 日</p>
        </div>

        <div className="prose prose-sm max-w-none space-y-8 text-foreground">

          <section>
            <h2 className="text-xl font-semibold mb-3">一、服務提供者</h2>
            <p className="text-muted-foreground leading-relaxed">
              本隱私權政策適用於「小跑豬海運」（以下簡稱「本服務」），由小跑豬海運 Piggy Express 提供。
              本服務網址為 <a href="https://run-piggy.com" className="text-primary underline">https://run-piggy.com</a>。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">二、我們收集的資料</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              當您使用本服務時，我們可能收集以下類型的個人資料：
            </p>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li><strong className="text-foreground">帳號資料：</strong>姓名、電子郵件地址、電話號碼</li>
              <li><strong className="text-foreground">物流資料：</strong>收件地址、包裹資訊、運費試算紀錄</li>
              <li><strong className="text-foreground">交易資料：</strong>付款紀錄、錢包餘額、交易明細</li>
              <li><strong className="text-foreground">使用紀錄：</strong>登入時間、操作記錄、裝置資訊</li>
              <li><strong className="text-foreground">LINE 帳號資料：</strong>如您透過 LINE 登入，我們將取得您的 LINE 顯示名稱及 LINE ID</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">三、資料使用目的</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">我們使用收集的資料用於以下目的：</p>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li>提供集運代購、運費試算及包裹追蹤服務</li>
              <li>處理付款及退款事宜</li>
              <li>發送包裹狀態更新通知</li>
              <li>客戶服務及問題處理</li>
              <li>改善服務品質及使用者體驗</li>
              <li>遵守法律義務</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">四、資料分享與揭露</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">
              我們不會出售您的個人資料。我們僅在以下情況下分享您的資料：
            </p>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li><strong className="text-foreground">物流夥伴：</strong>為完成包裹配送，必要時提供收件人資訊給合作物流公司</li>
              <li><strong className="text-foreground">支付服務：</strong>透過綠界支付等合規支付平台處理交易，資料受其隱私政策保護</li>
              <li><strong className="text-foreground">法律要求：</strong>依法律規定或政府機關要求提供必要資料</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">五、資料保存期限</h2>
            <p className="text-muted-foreground leading-relaxed">
              我們將在提供服務所需的期間內保存您的個人資料。帳號資料在您主動要求刪除帳號後 30 天內刪除。
              交易紀錄依相關法規保存 5 年。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">六、您的權利</h2>
            <p className="text-muted-foreground leading-relaxed mb-3">依據個人資料保護法，您享有以下權利：</p>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li>查詢或請求閱覽您的個人資料</li>
              <li>請求製給複製本</li>
              <li>請求補充或更正</li>
              <li>請求停止蒐集、處理或利用</li>
              <li>請求刪除</li>
            </ul>
            <p className="text-muted-foreground leading-relaxed mt-3">
              如需行使上述權利，請透過客服聯絡我們。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">七、Cookie 及追蹤技術</h2>
            <p className="text-muted-foreground leading-relaxed">
              本服務使用 Cookie 及類似技術來維持您的登入狀態及改善使用體驗。
              您可透過瀏覽器設定拒絕 Cookie，但這可能影響部分功能的正常使用。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">八、未成年人保護</h2>
            <p className="text-muted-foreground leading-relaxed">
              本服務不針對 13 歲以下兒童。若我們發現無意間收集了兒童的個人資料，
              將立即予以刪除。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">九、政策變更</h2>
            <p className="text-muted-foreground leading-relaxed">
              我們可能不定期更新本隱私權政策。重大變更時，我們將透過 APP 通知或電子郵件告知您。
              繼續使用本服務即表示您同意更新後的政策。
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-3">十、聯絡我們</h2>
            <p className="text-muted-foreground leading-relaxed">
              如您對本隱私權政策有任何疑問，請透過以下方式聯絡我們：
            </p>
            <div className="mt-3 p-4 bg-muted rounded-lg">
              <p className="text-foreground font-medium">小跑豬海運 Piggy Express</p>
              <p className="text-muted-foreground mt-1">網站：<a href="https://run-piggy.com" className="text-primary underline">https://run-piggy.com</a></p>
              <p className="text-muted-foreground">LINE 官方帳號：@runpiggy</p>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
