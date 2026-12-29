# Dinner Bill Mosaic v0.4.0 — Split the dishes, not the friendship.

Splitting lunch shouldn't mean guessing an average. Some friends skipped the drinks, some shared the main course, and a coupon or service fee makes the final total harder to reconcile. Dinner Bill Mosaic is a private local-first browser extension that lets each meal become a small mosaic: each dish has its own group and weights.

Try the synthetic receipt or the weekend dinner demo. The extension can recognize an English or Simplified Chinese receipt locally. You review candidate rows before importing them, decide who ate each dish, enter the bill-level discount and any additional service or tax, and see each person's exact share in cents. The receipt can be reconciled against its final total before you copy a breakdown or export a CSV. It never sends payment, contacts friends or uploads the receipt.

**New in v0.2.0: from splitting the bill to settling the meal.** Enter how much each guest actually paid the restaurant. Once the final receipt total, calculated bill and recorded restaurant payments reconcile exactly, the extension proposes who could reimburse whom. Unknown payments are distinct from confirmed zero payments; incomplete or inconsistent records block the transfer suggestion. You can also directly correct recognized receipt rows, restore the original OCR text in memory, and receive a warning when re-parsing might add duplicate dishes. The draft retains payment amounts and accepts the earlier version's schema.

## 中文发布介绍

聚餐结束拆账单有时比吃饭还麻烦：谁没喝饮料？谁点了单独的菜？优惠和服务费怎么分？「聚餐账单拼图」把每道菜变成一块拼图，支持本地中英文小票识别、按参与人和权重分担菜价、优惠、服务费与税费，不让任何一分钱凭空消失。

请先加载虚构演示，尝试调整一份菜的权重；随后把小票应付改一分钱，看看差额提示。欢迎在项目讨论区留下你觉得难拆分的情景或使用体验。请勿发布真实票据、姓名、支付凭证或未加密草稿。

This developer preview includes automated calculations and Chromium dashboard testing. OCR is a suggestion, not verification; always check the receipt against the result before paying.

**v0.2.0 新增：** 实际向餐厅付了多少钱、还要给哪位朋友补多少钱，一次算清。小票应付、账单分摊和餐厅已付款三者完全一致才提供转账建议；未录入不被误当成 0。OCR 候选可修改，误编辑可恢复本次原文，重复识别相似菜品会提示。所有建议均为人工核对文本，不执行付款。

**New in v0.3.0 — remember the meal, avoid paying twice.** When a peer transfer actually happens, manually confirm it (or record a prior partial transfer). The local ledger then updates remaining suggestions instead of repeating the settled amount. Named meal snapshots can be searched, restored, reused as fresh templates, and merged from backups without overwriting conflicting IDs. Ordinary files remain unencrypted and the app cannot verify or execute transfers.

**v0.3.0 新增：** 已真实发生的朋友转账可以人工确认，剩余金额即时重算，避免继续看到已经补给朋友的原建议。多桌多次聚餐可独立命名归档，搜索、恢复、复用为新账单或合并导入备份。仅有本机记录，不自动核实或执行真实转账；恢复旧档案后尤其需要核对快照之后发生的付款。

**New in v0.4.0 — share less, preserve safely.** Preview a private-by-selection statement for one dinner guest, optionally omitting their dish list. It includes only their allocation, confirmed transfers involving them and remaining suggestions; unrelated guests' amounts and the original receipt stay out. Copy or download it manually. Export all named archive snapshots as a password-encrypted authenticated backup using browser-native Web Crypto; ordinary JSON remains supported. A wrong password or modified encrypted file is rejected before merging. Encryption applies to the exported backup only, not browser storage. This is not a payment service.

**v0.4.0 新增：** 不用把整张账单发到群里。选择一位朋友、预览其本人分摊与相关确认/剩余转账，可关闭菜品明细，确认后手动复制或下载。历史聚餐档案支持密码加密备份，旧 JSON 仍可导入；错误密码或篡改文件不能覆盖现有记录。仅加密导出的备份，本机档案仍为普通数据，忘记密码无法恢复。
