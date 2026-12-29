# Dinner Bill Mosaic · 聚餐账单拼图 v0.4.0

**一张小票，每个人一块拼图。** 拍摄或导入小票，核对识别结果，选择每道菜的参与者，分摊优惠、服务费和税费，最终把每人金额精确核对到分，再对照餐厅实际付款和已确认的朋友转账，生成剩余补款建议，归档多次聚餐。

![Dashboard with fictional meal](dashboard-preview.png)

## 下载与安装 / Install
1. 下载发布页的 ZIP，并完整解压。保留同目录所有文件（包括 OCR 运行时与语言模型）。
2. Chrome 打开 `chrome://extensions`，Edge 打开 `edge://extensions`。启用开发者模式，点击「加载已解压的扩展程序」。
3. 选中含 `manifest.json` 的文件夹。点击扩展图标打开仪表板。
4. 先用「载入演示」体验，不必提交真实小票。

Developers can also serve the folder over a local HTTP server and open dashboard.html; image OCR needs a local origin or an unpacked extension, not an arbitrary file:// page. This is an initial developer preview, not a browser-store listing. Native toolbar installation was attempted but unavailable in this test environment (full browser download refused; headless shell did not start extension worker). The actual dashboard and equivalent CSP passed headless Chromium regression.

## 功能 / Features

- **本地小票 OCR**：捆绑 Tesseract.js 7，英文和简体中文语言模型。选择 JPG/PNG/WebP（≤12 MiB），不上传、不保存原图或 OCR 原文。也支持手动粘贴「名称 金额」。
- **先核对再导入**：识别输出是候选，不是财务事实。菜品默认不选中，确认后添加且仍需选择分摊者。未解析原文可查看；候选名称、数量、行总价及费用可直接编辑。恢复本次识别原文可重建候选；重复添加相似菜品会提示。优惠、服务费、税费及应付分别手动采用。退菜、负税或格式不明的行保留人工核对。
- **精确分摊**：行总价与每份单价模式；点击参与者、设置 0 至 999 权重；一键全员等份、清空或复制菜品。同一人可分得双份、或不参与某道菜。
- **优惠与费用**：输入全单优惠金额，分别设置服务费与税费按折后金额比例或全部参与者均分。不独立推断应缴税；税已包含在菜品中时不要再填。
- **金额对账**：小票实际应付可选填。输入后比较账单总额，差额未消除时停止复制、CSV 与打印，防止把错误金额分享出去；未输入原单金额时标记「待核对原单」。
- **餐后结算（v0.2.0）**：记录每位实际向餐厅付出的金额，空白表示未知、0 表示确认没付。支持多人垫付和按一人垫付快速填入（明确确认后覆盖记录）。只有小票应付、计算总额和餐厅已付款总额相等且每位均录入有效金额时，才生成朋友之间的补款方向与金额，支持复制建议。
- **朋友间转账确认（v0.3.0）**：只有实际发生后才手工标记「已转账」，也可录入此前已发生的部分付款。确认记录参与整数分净额计算；建议自动更新为尚需补款，已确认项不会再次作为原建议出现。需人工修正时可删除本机记录，并明确提示实际付款不会撤销。录入真实确认后不允许直接更换币种或删除关联参与者，避免损坏历史记录。
- **聚餐档案（v0.3.0）**：多个命名快照独立于工作草稿，支持搜索名字、参与者、日期及币种；恢复包含结算历史的快照，或复制为新账单模板（保留菜品/参与者/权重，清空旧优惠、费税、原单核对、实付和转账确认）。全档案 JSON 可合并导入；同编号相同记录及冲突均跳过，绝不覆盖，先校验后保存。最多 60 份、约 100 万字符，建议独立窗口操作。
- **个人对账单（v0.4.0）**：完整核对并可结算后，选择一位朋友、预览只含其本人菜品分摊（可关闭）、费用、餐厅实际付款、确认过的本人相关转账和剩余建议。只包含必要的收/付款对象名字，不含其他参与者的菜品或个人余额、全单金额和原票。检查后复制或下载 TXT，默认不发送。
- **加密档案备份（v0.4.0）**：使用本机 Web Crypto，PBKDF2-SHA256（600,000 轮，每次随机 16 字节盐）派生 AES-256-GCM 密钥（随机 12 字节 IV、128 位认证标签）。输入两次至少 12 字符的长密码，导出独立加密文件。合并导入时输原密码，错误密码、内容篡改、非法参数与冲突不会覆盖现有档案；旧未加密档案仍可导入。仅加密备份，不加密本机数据；遗忘密码无法恢复。
- **分享与草稿**：复制详细/简洁文本、下载 CSV、打印清单。手动保存/恢复本地草稿，导入/导出 JSON，主动清除已保存草稿。不会主动发送给任何人，也不会执行支付。新草稿 schema 3 保留实际付款和朋友转账确认记录，兼容 schema 1/2 旧草稿。schema 1 缺失的餐厅付款视为未知，不推测为 0；schema 1/2 没有朋友转账确认历史。独立档案格式为 dinner-archive/1。
- 中文桌面和窄屏响应式界面。支持 1–30 位参与者、150 条菜品、两位小数币种（CNY/USD/EUR/HKD/GBP/TWD）；不自动换汇。

## 精度与规则 / Arithmetic

所有金额解析为整数分。每道菜按权重用 BigInt 计算比例份额、最大余数法分配剩余的分；并列时按参与者的列表顺序。这样每道菜的分摊总和总是等于该菜品总额。全单优惠按原菜品小计比例分给每人，服务费/税费按折后小计比例（或均分）分别精确分配。折后总计为 0 时，非零额外费用必须显式选择均分。任何参与者都不会产生负应付。输入上限为单笔/合计 10,000,000.00。

虚构演示：菜品 138.00 − 优惠 12.00 + 服务费 9.00 = 135.00。小林 43.21、阿杰 43.21、小雨 48.58，总和 135.00。若小林确实已向餐厅付 135.00，另外两人均确认未付，则建议小雨 → 小林 48.58、阿杰 → 小林 43.21。

### 实际付款及补款算法
先填写小票实际应付，对齐菜品/优惠/费用的计算总额，再记录每人已向餐厅付的钱（不包括朋友间转账）。朋友间已经实际转账，可单独明确记录。每人餐厅实付 + 已向朋友转出 − 已从朋友收回 − 应分摊，得到净额：正数待收、负数待补。按金额降序、同额按参与者顺序匹配少付与多垫者，每次转账为两方尚未匹配金额的最小值。所有数值以整数分计算，建议方向确定，最终每人净负担与应分摊精确一致。不保证全局最少转账次数。只在用户明确确认已经真实发生后才计入朋友转账历史；未录入的真实付款仍无法感知，因此务必人工核对，避免重复付款。历史保留时重新编辑账单会重新计算剩余金额，不抹掉已确认记录。恢复旧快照前也需核对快照时点之后是否还有转账。

![Synthetic settlement suggestions](settlement-preview.png)
![Actual restaurant payments](payments-preview.png)

![Archived synthetic bills](archive-preview.png)

![Private per-person statement](personal-preview.png)

![Encrypted backup password dialog](encrypted-backup-preview.png)

![Confirmed actual peer transfers](peer-history-preview.png)

注意：小票 OCR 并非保证正确，特别是模糊、反光、手写、躺拍、多列、金额中使用逗号作小数点、已包含优惠的金额及包含多个数量的复杂行。请人工核对后采用。当前不做银行卡付款、退款、汇率换算、区域税收自动计算或多人实时同步。

## 隐私 / Privacy

无后端、无遥测、无账号、无外部网站权限。图片和识别文字（含恢复原始文字缓存）只存在当前页面中，清除/关闭页面后不保留；明确「保存草稿」或「归档当前账单」才用浏览器 localStorage 保存账单数据。归档是独立副本；清除工作草稿不会删除档案。草稿和导出的 JSON/CSV **未加密**；参与者姓名、餐厅付款、分摊金额和确认转账可能敏感。可选择加密导出全档案；普通 JSON 工作草稿/档案、CSV、TXT 和浏览器本地数据仍为明文。密码不会故意持久保存或发送，浏览器内存、系统剪贴板或受损设备并非加密文件的保护范围。复制文本由用户决定是否发送。移除扩展或清除网站数据可能丢失已保存草稿，请妥善备份。

## Development & validation

Node 22+ recommended. Install the optional dev test dependency, run unit and browser checks:

```sh
npm install
npm run check
npm test
npx playwright install chromium
npm run test:browser
```

The test runner accepts `CHROMIUM_PATH` for an isolated Chromium executable and `PLAYWRIGHT_MODULE` for a configured compatible module. Local tests use synthetic English and Simplified Chinese receipt files only, plus fictional restaurant payment patterns. See [TEST-RESULTS.md](TEST-RESULTS.md), [MANUAL.md](MANUAL.md) and [ITERATIONS.md](ITERATIONS.md).

Bundled third-party files and upstream licenses are listed in `OCR-NOTICE.txt` and the retained `OCR-*` license/notice files; OCR runtime assets came from the already bundled Warranty Time Machine project, unchanged. This preview has not yet selected a reusable first-party open-source license; third-party licenses remain in force.

[Read the bilingual launch article](LAUNCH.md).
