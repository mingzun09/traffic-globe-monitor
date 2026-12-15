export type LocaleCode = 'zh-CN' | 'zh-TW' | 'en' | 'ja';
export type LocalePreference = 'auto' | LocaleCode;

export const SUPPORTED_LOCALES: ReadonlyArray<{ code: LocaleCode; label: string }> = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
];

const STORAGE_KEY_LANG_PREF = 'tgm_lang_pref_v2';

export interface I18nDict {
  pageTitle: string;
  brandTitle: string;
  serverDefaultLabel: string;
  serverDefaultCity: string;
  // Status pills
  pillSim: string;
  pillWs: string;
  pillSse: string;
  pillCfSuffix: string;
  pillConnecting: string;
  pillError: string;
  // Feed status texts
  statusInit: string;
  statusSimRunning: string;
  statusWsConnecting: string;
  statusWsAuthing: string;
  statusWsAuthed: string;
  statusWsConnected: string;
  statusWsAuthFailed: string;
  statusWsErrorRetry: string;
  statusWsMissingUrl: string;
  statusSseConnecting: string;
  statusSseConnected: string;
  statusSseErrorRetry: string;
  statusSseMissingUrl: string;
  statusReconnecting: string;
  // Topbar KPIs (concise to prevent overflow in EN/JA)
  kpiLiveArcs: string;
  kpiThroughput: string;
  kpiThreats1m: string;
  kpi24hNodes: string;
  // Topbar buttons
  btnFocusServer: string;
  btnFocusServerTitle: string;
  btnMinimalView: string;
  btnMinimalViewTitle: string;
  btnConnectConfig: string;
  langSelectAria: string;
  langAutoOption: string;
  // Left panel: Server Telemetry
  secTelemetry: string;
  lblCpu: string;
  lblMem: string;
  lblDiskIo: string;
  lblNetBw: string;
  lblRead: string;
  lblWrite: string;
  lblInbound: string;
  lblOutbound: string;
  lblPeak: string;
  // Left panel: View & Legend
  secViewControls: string;
  toggle24hTitle: string;
  toggle24hOffMeta: string;
  toggle24hOnMeta: string;
  toggleRotateTitle: string;
  toggleRotateSub: string;
  simIntensityLabel: string;
  simLow: string;
  simNormal: string;
  simSurge: string;
  btnDrill: string;
  btnDrillTitle: string;
  dirFilterLabel: string;
  dirAll: string;
  dirInbound: string;
  dirOutbound: string;
  legendInbound: string;
  legendOutbound: string;
  legendThreat: string;
  tipDirection: string;
  tipDirInbound: string;
  tipDirOutbound: string;
  secLegend: string;
  fadeCaption: string;
  // Traffic tiers
  tierSmall: string;
  tierMedium: string;
  tierLarge: string;
  tierXlarge: string;
  tierThreat: string;
  tierThreatRange: string;
  // Fade stages
  fadeExpired: string;
  fadeS1: string;
  fadeS2: string;
  fadeS3: string;
  fadeS4: string;
  fadeS5: string;
  // Right panel: Security Posture
  threatKicker: string;
  levelNormal: string;
  levelElevated: string;
  levelHigh: string;
  levelCritical: string;
  abnormalIps: string;
  chipScanner: string;
  chipRateFlood: string;
  chipAiBot: string;
  chipWafBlock: string;
  // Right panel: Burst list
  secBurst: string;
  burstTagCount: string;
  burstEmpty: string;
  burstSteady: string;
  burstFlood: string;
  burstHeavy: string;
  burstRapid: string;
  burstPktStat: string;
  burstLatestPrefix: string;
  burstStartPrefix: string;
  burstWindowTitle: string;
  // Right panel: Live feed
  filterAll: string;
  filterThreat: string;
  filterLarge: string;
  btnPause: string;
  btnResume: string;
  feedHint: string;
  badgeCfEdge: string;
  ttlPersistent: string;
  ttlFaded: string;
  eventTimeTitle: string;
  // Footer
  footerServerPrefix: string;
  footerControlsHint: string;
  // Hover tooltips
  tipLocation: string;
  tipCoords: string;
  tipRole: string;
  tipRoleValue: string;
  tipTime: string;
  tipLastActive: string;
  tipSource: string;
  tipSrcCf: string;
  tipSrcOrigin: string;
  tipRequest: string;
  tipTrafficStatus: string;
  tipFadeStage: string;
  tipRemainSec: string;
  tip24hPrefix: string;
  tipTotalTraffic: string;
  tipReqThreats: string;
  tipReqThreatsVal: string;
  tipTopPath: string;
  // Threat reasons
  reasonScanner: string;
  reasonAiBot: string;
  reasonWafStatus: string;
  reasonFlood429: string;
  reasonRate429: string;
  reasonServerErr: string;
  // Config & Quick-Connect Modal
  dlgTitle: string;
  dlgSubtitle: string;
  qkTitle: string;
  qkDesc: string;
  qkPlaceholder: string;
  qkBtnConnect: string;
  qkBtnCopy: string;
  qkCopied: string;
  qkInvalid: string;
  qkConnectedToast: string;
  deployBoxSummary: string;
  deployLinuxLabel: string;
  deployCfLabel: string;
  deployWinLabel: string;
  btnCopyCmd: string;
  cmdCopied: string;
  manualBoxSummary: string;
  lgdFeed: string;
  lblFeedMode: string;
  optModeSim: string;
  optModeWs: string;
  optModeSse: string;
  lblFeedToken: string;
  phFeedToken: string;
  lblFeedEndpoint: string;
  lgdServer: string;
  lblServerName: string;
  lblServerIp: string;
  lblServerCity: string;
  lblServerLat: string;
  lblServerLon: string;
  btnResetDefault: string;
  btnCancel: string;
  btnApply: string;
  // IP Inspector & Pinned Arc Spotlight
  inspTitle: string;
  inspArcPinned: string;
  inspFocusArc: string;
  inspClose: string;
  inspCopyIpAria: string;
  inspCopied: string;
  inspCopyFailed: string;
  inspLoading: string;
  inspPrivateNote: string;
  inspErrorNote: string;
  inspGeo: string;
  inspAsn: string;
  inspIsp: string;
  inspOrg: string;
  inspDomainProto: string;
  inspCoordTz: string;
  inspSourceProvider: string;
  inspExternalSites: string;
  inspBurstMeta: string;
  inspUnknown: string;
  weekdays: readonly [string, string, string, string, string, string, string];
}

const DICTS: Record<LocaleCode, I18nDict> = {
  'zh-CN': {
    pageTitle: 'Traffic Globe · 3D 服务器实时流量与安全态势监控',
    brandTitle: 'Traffic Globe',
    serverDefaultLabel: '服务器',
    serverDefaultCity: '香港节点',
    pillSim: '仿真演示',
    pillWs: 'WSS 实时',
    pillSse: 'SSE 实时',
    pillCfSuffix: ' + CF 边缘',
    pillConnecting: '连接中',
    pillError: '未连接',
    statusInit: '正在初始化 3D 态势引擎...',
    statusSimRunning: '本地仿真演示中 · 点击右上角「接入配置」粘贴一键密钥连接真实服务器',
    statusWsConnecting: '正在连接 {url}',
    statusWsAuthing: 'TLS 通道已建立，正在执行首帧鉴权...',
    statusWsAuthed: '已安全连接 · {url}',
    statusWsConnected: '已连接 · {url}',
    statusWsAuthFailed: '鉴权失败 (4001)：请核对接入密钥或 Token',
    statusWsErrorRetry: '连接中断，正在自动重连...',
    statusWsMissingUrl: '请粘贴一键接入密钥，或在手动配置中填写 WSS 地址',
    statusSseConnecting: '正在连接 SSE · {url}',
    statusSseConnected: 'SSE 已连接 · {url}',
    statusSseErrorRetry: 'SSE 连接中断，正在自动重连...',
    statusSseMissingUrl: '请填写有效的 SSE 地址',
    statusReconnecting: '{sec}s 后尝试第 {n} 次重连...',
    kpiLiveArcs: '活跃连接 (60s)',
    kpiThroughput: '实时收发',
    kpiThreats1m: '近 1m 威胁',
    kpi24hNodes: '24h 源区域',
    btnFocusServer: '聚焦源站',
    btnFocusServerTitle: '将镜头平滑聚焦到目标服务器位置',
    btnMinimalView: '精简视图',
    btnMinimalViewTitle: '隐藏侧边面板，仅保留全屏 3D 地球与顶栏',
    btnConnectConfig: '接入配置',
    langSelectAria: '切换界面语言',
    langAutoOption: '自动 (跟随浏览器)',
    secTelemetry: '服务器实时状态',
    lblCpu: '处理器 CPU',
    lblMem: '物理内存',
    lblDiskIo: '磁盘读写',
    lblNetBw: '网卡吞吐',
    lblRead: '读',
    lblWrite: '写',
    lblInbound: '入站',
    lblOutbound: '出站',
    lblPeak: '峰值 {v} Mbps',
    secViewControls: '视图与图层',
    toggle24hTitle: '叠加 24 小时历史弧线',
    toggle24hOffMeta: '默认关闭 · 已缓存 {n} 个聚合源点',
    toggle24hOnMeta: '已叠加 {n} 个源点 · 累计 {bytes}',
    toggleRotateTitle: '地球平滑自转',
    toggleRotateSub: '拖拽旋转 · 滚轮无级缩放',
    simIntensityLabel: '仿真密度',
    simLow: '低',
    simNormal: '标准',
    simSurge: '高峰',
    btnDrill: '演练脉冲',
    btnDrillTitle: '发送一波模拟威胁流量以预览告警效果',
    dirFilterLabel: '弧线方向',
    dirAll: '双向',
    dirInbound: '↓ 接收',
    dirOutbound: '↑ 发送',
    legendInbound: '接收 · IP → 服务器（天青→靛紫）',
    legendOutbound: '发送 · 服务器 → IP（翠绿→暖橙）',
    legendThreat: '威胁拦截 · WAF / 扫描 / 429',
    tipDirection: '传输方向',
    tipDirInbound: '↓ 接收数据 (客户端 → 服务器)',
    tipDirOutbound: '↑ 发送数据 (服务器 → 客户端)',
    secLegend: '双向流量图例与 60s 衰减',
    fadeCaption: '单次非持续请求在 60 秒内按 5 段透明度平滑淡出直至消失',
    tierSmall: '轻量请求',
    tierMedium: '常规业务',
    tierLarge: '中高负载',
    tierXlarge: '大包传输',
    tierThreat: '威胁 / 拦截',
    tierThreatRange: 'WAF / 扫描 / 429',
    fadeExpired: '已淡出',
    fadeS1: '0–10s (100%)',
    fadeS2: '10–25s (78%)',
    fadeS3: '25–40s (52%)',
    fadeS4: '40–52s (26%)',
    fadeS5: '52–60s (10%→0)',
    threatKicker: '安全态势',
    levelNormal: '正常',
    levelElevated: '轻度关注',
    levelHigh: '威胁升高',
    levelCritical: '高危告警',
    abnormalIps: '{n} 个异常源 IP',
    chipScanner: '敏感扫描',
    chipRateFlood: '429 洪峰',
    chipAiBot: 'AI 爬虫',
    chipWafBlock: 'WAF 拦截',
    secBurst: '高频 / 大流量源 IP',
    burstTagCount: '{n} 个源 · 60s',
    burstEmpty: '近 60 秒无连续高频或大流量异常源 IP',
    burstSteady: '持续发包',
    burstFlood: '429 连发 ({n})',
    burstHeavy: '大流量',
    burstRapid: '高频连发',
    burstPktStat: '{req}包/{sec}s · {bytes}',
    burstLatestPrefix: '最近',
    burstStartPrefix: '起',
    burstWindowTitle: '活跃窗口: {start} ~ {end}',
    filterAll: '全部',
    filterThreat: '威胁',
    filterLarge: '≥1 MB',
    btnPause: '暂停',
    btnResume: '继续',
    feedHint: '点击高频 IP 或事件记录：高亮显示专属弧线并查询公开 IP 详情',
    badgeCfEdge: 'CF 边缘',
    ttlPersistent: '长连接',
    ttlFaded: '已淡出',
    eventTimeTitle: '事件时间: {t}',
    footerServerPrefix: '{label} · {ip} · {city} ({coord})',
    footerControlsHint: '拖拽旋转 · 滚轮缩放（弧线粗细自适应） · 悬停节点查看详情',
    tipLocation: '位置',
    tipCoords: '坐标',
    tipRole: '节点角色',
    tipRoleValue: '核心监控源站',
    tipTime: '时间',
    tipLastActive: '最近活跃',
    tipSource: '采集点',
    tipSrcCf: 'Cloudflare 边缘拦截',
    tipSrcOrigin: '源站实时流量',
    tipRequest: '请求',
    tipTrafficStatus: '大小 / 状态',
    tipFadeStage: '衰减进度',
    tipRemainSec: '剩余 {s}s',
    tip24hPrefix: '24h 聚合',
    tipTotalTraffic: '24h 流量',
    tipReqThreats: '请求 / 威胁',
    tipReqThreatsVal: '{req} 次 · 威胁 {th} 次',
    tipTopPath: '主要路径',
    reasonScanner: '敏感路径/扫描探测 ({path})',
    reasonAiBot: 'AI 爬虫访问 ({ua})',
    reasonWafStatus: '策略拦截 (HTTP {code})',
    reasonFlood429: '单 IP 429 高频洪峰 ({n}/min)',
    reasonRate429: '触发速率限制 (HTTP 429)',
    reasonServerErr: '源站异常响应 (HTTP {code})',
    dlgTitle: '服务器接入与一键部署',
    dlgSubtitle: '粘贴部署脚本生成的单行密钥即可秒连；支持首帧加密鉴权，URL 零密钥留痕',
    qkTitle: '一键密钥接入（推荐）',
    qkDesc: '在服务器运行一键安装指令后，复制输出的 tgm1_... 密钥粘贴至下方即可自动识别地址、鉴权并同步源站坐标：',
    qkPlaceholder: '粘贴 tgm1_... 一键接入密钥',
    qkBtnConnect: '立即连接',
    qkBtnCopy: '导出当前密钥',
    qkCopied: '已复制密钥',
    qkInvalid: '密钥格式无效，请确认以 tgm1_ 开头且复制完整',
    qkConnectedToast: '已解析密钥并启动安全连接',
    deployBoxSummary: '查看服务器一条命令部署脚本（Linux / macOS / Windows / Cloudflare 自动接入）',
    deployLinuxLabel: 'Linux (Ubuntu/Debian/CentOS/Alpine) & macOS 一键部署：',
    deployCfLabel: '含域名 + Cloudflare 边缘 WAF 一键自动配置（自动发现 Zone 与规则）：',
    deployWinLabel: 'Windows Server / Windows 10+ (PowerShell) 一键部署：',
    btnCopyCmd: '复制',
    cmdCopied: '已复制',
    manualBoxSummary: '手动高级配置（自定义地址 / Token / 演示服务器坐标）',
    lgdFeed: '数据流与鉴权',
    lblFeedMode: '运行模式',
    optModeSim: '本地仿真演示 (Simulation)',
    optModeWs: 'WebSocket 实时流（首帧加密鉴权 · 推荐）',
    optModeSse: 'Server-Sent Events (SSE 实时流)',
    lblFeedToken: '鉴权 Token',
    phFeedToken: 'WSS 首帧加密发送，不拼入 URL',
    lblFeedEndpoint: 'WS / SSE 地址',
    lgdServer: '源站标牌与初始坐标（连接实流后由服务端自动同步）',
    lblServerName: '显示名称',
    lblServerIp: '源站 IP',
    lblServerCity: '城市 / 区域',
    lblServerLat: '纬度 (Lat)',
    lblServerLon: '经度 (Lon)',
    btnResetDefault: '恢复演示默认',
    btnCancel: '取消',
    btnApply: '保存并应用',
    inspTitle: 'IP 弧线追踪与公开情报',
    inspArcPinned: '弧线已高亮聚焦',
    inspFocusArc: '居中弧线',
    inspClose: '退出聚焦',
    inspCopyIpAria: '复制 IP 地址',
    inspCopied: '已复制',
    inspCopyFailed: '复制失败',
    inspLoading: '正在从公开 IP 情报接口查询详细信息...',
    inspPrivateNote: '该地址属于局域网或 RFC 保留网段，无公网归属记录',
    inspErrorNote: '公开接口暂不可达，可直接点击下方公开网站查看完整详情',
    inspGeo: '公开归属地',
    inspAsn: '自治系统 ASN',
    inspIsp: '运营商 ISP',
    inspOrg: '所属机构',
    inspDomainProto: '域名 / 协议',
    inspCoordTz: '坐标 / 时区',
    inspSourceProvider: '情报来源',
    inspExternalSites: '公开网站查询',
    inspBurstMeta: '60s 累计 {req} 包 / {sec}s · {bytes}',
    inspUnknown: '暂无数据',
    weekdays: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
  },
  'zh-TW': {
    pageTitle: 'Traffic Globe · 3D 伺服器即時流量與安全態勢監控',
    brandTitle: 'Traffic Globe',
    serverDefaultLabel: '伺服器',
    serverDefaultCity: '香港節點',
    pillSim: '模擬展示',
    pillWs: 'WSS 即時',
    pillSse: 'SSE 即時',
    pillCfSuffix: ' + CF 邊緣',
    pillConnecting: '連線中',
    pillError: '未連線',
    statusInit: '正在初始化 3D 態勢引擎...',
    statusSimRunning: '本地模擬展示中 · 點擊右上角「接入設定」貼上一鍵金鑰連線真實伺服器',
    statusWsConnecting: '正在連線 {url}',
    statusWsAuthing: 'TLS 通道已建立，正在執行首幀鑑權...',
    statusWsAuthed: '已安全連線 · {url}',
    statusWsConnected: '已連線 · {url}',
    statusWsAuthFailed: '鑑權失敗 (4001)：請核對接入金鑰或 Token',
    statusWsErrorRetry: '連線中斷，正在自動重連...',
    statusWsMissingUrl: '請貼上一鍵接入金鑰，或在手動設定中填寫 WSS 位址',
    statusSseConnecting: '正在連線 SSE · {url}',
    statusSseConnected: 'SSE 已連線 · {url}',
    statusSseErrorRetry: 'SSE 連線中斷，正在自動重連...',
    statusSseMissingUrl: '請填寫有效的 SSE 位址',
    statusReconnecting: '{sec}s 後嘗試第 {n} 次重連...',
    kpiLiveArcs: '活躍連線 (60s)',
    kpiThroughput: '即時收發',
    kpiThreats1m: '近 1m 威脅',
    kpi24hNodes: '24h 來源區',
    btnFocusServer: '聚焦源站',
    btnFocusServerTitle: '將鏡頭平滑聚焦到目標伺服器位置',
    btnMinimalView: '精簡視圖',
    btnMinimalViewTitle: '隱藏側邊面板，僅保留全螢幕 3D 地球與頂欄',
    btnConnectConfig: '接入設定',
    langSelectAria: '切換介面語言',
    langAutoOption: '自動 (跟隨瀏覽器)',
    secTelemetry: '伺服器即時狀態',
    lblCpu: '處理器 CPU',
    lblMem: '實體記憶體',
    lblDiskIo: '磁碟讀寫',
    lblNetBw: '網卡吞吐',
    lblRead: '讀',
    lblWrite: '寫',
    lblInbound: '入站',
    lblOutbound: '出站',
    lblPeak: '峰值 {v} Mbps',
    secViewControls: '視圖與圖層',
    toggle24hTitle: '疊加 24 小時歷史弧線',
    toggle24hOffMeta: '預設關閉 · 已快取 {n} 個聚合源點',
    toggle24hOnMeta: '已疊加 {n} 個源點 · 累計 {bytes}',
    toggleRotateTitle: '地球平滑自轉',
    toggleRotateSub: '拖曳旋轉 · 滾輪無段縮放',
    simIntensityLabel: '模擬密度',
    simLow: '低',
    simNormal: '標準',
    simSurge: '高峰',
    btnDrill: '演練脈衝',
    btnDrillTitle: '發送一波模擬威脅流量以預覽告警效果',
    dirFilterLabel: '弧線方向',
    dirAll: '雙向',
    dirInbound: '↓ 接收',
    dirOutbound: '↑ 傳送',
    legendInbound: '接收 · IP → 伺服器（天青→靛紫）',
    legendOutbound: '傳送 · 伺服器 → IP（翠綠→暖橙）',
    legendThreat: '威脅攔截 · WAF / 掃描 / 429',
    tipDirection: '傳輸方向',
    tipDirInbound: '↓ 接收資料 (用戶端 → 伺服器)',
    tipDirOutbound: '↑ 傳送資料 (伺服器 → 用戶端)',
    secLegend: '雙向流量圖例與 60s 衰減',
    fadeCaption: '單次非持續請求於 60 秒內按 5 段透明度平滑淡出直至消失',
    tierSmall: '輕量請求',
    tierMedium: '常規業務',
    tierLarge: '中高負載',
    tierXlarge: '大封包傳輸',
    tierThreat: '威脅 / 攔截',
    tierThreatRange: 'WAF / 掃描 / 429',
    fadeExpired: '已淡出',
    fadeS1: '0–10s (100%)',
    fadeS2: '10–25s (78%)',
    fadeS3: '25–40s (52%)',
    fadeS4: '40–52s (26%)',
    fadeS5: '52–60s (10%→0)',
    threatKicker: '安全態勢',
    levelNormal: '正常',
    levelElevated: '輕度關注',
    levelHigh: '威脅升高',
    levelCritical: '高危告警',
    abnormalIps: '{n} 個異常源 IP',
    chipScanner: '敏感掃描',
    chipRateFlood: '429 洪峰',
    chipAiBot: 'AI 爬蟲',
    chipWafBlock: 'WAF 攔截',
    secBurst: '高頻 / 大流量源 IP',
    burstTagCount: '{n} 個源 · 60s',
    burstEmpty: '近 60 秒無連續高頻或大流量異常源 IP',
    burstSteady: '持續發包',
    burstFlood: '429 連發 ({n})',
    burstHeavy: '大流量',
    burstRapid: '高頻連發',
    burstPktStat: '{req}包/{sec}s · {bytes}',
    burstLatestPrefix: '最近',
    burstStartPrefix: '起',
    burstWindowTitle: '活躍視窗: {start} ~ {end}',
    filterAll: '全部',
    filterThreat: '威脅',
    filterLarge: '≥1 MB',
    btnPause: '暫停',
    btnResume: '繼續',
    feedHint: '點擊高頻 IP 或事件記錄：高亮顯示專屬弧線並查詢公開 IP 詳情',
    badgeCfEdge: 'CF 邊緣',
    ttlPersistent: '長連線',
    ttlFaded: '已淡出',
    eventTimeTitle: '事件時間: {t}',
    footerServerPrefix: '{label} · {ip} · {city} ({coord})',
    footerControlsHint: '拖曳旋轉 · 滾輪縮放（弧線粗細自適應） · 懸停節點查看詳情',
    tipLocation: '位置',
    tipCoords: '座標',
    tipRole: '節點角色',
    tipRoleValue: '核心監控源站',
    tipTime: '時間',
    tipLastActive: '最近活躍',
    tipSource: '採集點',
    tipSrcCf: 'Cloudflare 邊緣攔截',
    tipSrcOrigin: '源站即時流量',
    tipRequest: '請求',
    tipTrafficStatus: '大小 / 狀態',
    tipFadeStage: '衰減進度',
    tipRemainSec: '剩餘 {s}s',
    tip24hPrefix: '24h 聚合',
    tipTotalTraffic: '24h 流量',
    tipReqThreats: '請求 / 威脅',
    tipReqThreatsVal: '{req} 次 · 威脅 {th} 次',
    tipTopPath: '主要路徑',
    reasonScanner: '敏感路徑/掃描探測 ({path})',
    reasonAiBot: 'AI 爬蟲存取 ({ua})',
    reasonWafStatus: '策略攔截 (HTTP {code})',
    reasonFlood429: '單 IP 429 高頻洪峰 ({n}/min)',
    reasonRate429: '觸發速率限制 (HTTP 429)',
    reasonServerErr: '源站異常回應 (HTTP {code})',
    dlgTitle: '伺服器接入與一鍵部署',
    dlgSubtitle: '貼上部署腳本產生的單行金鑰即可秒連；支援首幀加密鑑權，URL 零金鑰留痕',
    qkTitle: '一鍵金鑰接入（推薦）',
    qkDesc: '在伺服器執行一鍵安裝指令後，複製輸出的 tgm1_... 金鑰貼至下方即可自動識別位址、鑑權並同步源站座標：',
    qkPlaceholder: '貼上 tgm1_... 一鍵接入金鑰',
    qkBtnConnect: '立即連線',
    qkBtnCopy: '匯出目前金鑰',
    qkCopied: '已複製金鑰',
    qkInvalid: '金鑰格式無效，請確認以 tgm1_ 開頭且複製完整',
    qkConnectedToast: '已解析金鑰並啟動安全連線',
    deployBoxSummary: '查看伺服器一條指令部署腳本（Linux / macOS / Windows / Cloudflare 自動接入）',
    deployLinuxLabel: 'Linux (Ubuntu/Debian/CentOS/Alpine) & macOS 一鍵部署：',
    deployCfLabel: '含網域 + Cloudflare 邊緣 WAF 一鍵自動設定（自動探索 Zone 與規則）：',
    deployWinLabel: 'Windows Server / Windows 10+ (PowerShell) 一鍵部署：',
    btnCopyCmd: '複製',
    cmdCopied: '已複製',
    manualBoxSummary: '手動進階設定（自訂位址 / Token / 展示伺服器座標）',
    lgdFeed: '資料流與鑑權',
    lblFeedMode: '運作模式',
    optModeSim: '本地模擬展示 (Simulation)',
    optModeWs: 'WebSocket 即時流（首幀加密鑑權 · 推薦）',
    optModeSse: 'Server-Sent Events (SSE 即時流)',
    lblFeedToken: '鑑權 Token',
    phFeedToken: 'WSS 首幀加密傳送，不拼入 URL',
    lblFeedEndpoint: 'WS / SSE 位址',
    lgdServer: '源站標牌與初始座標（連線實流後由伺服端自動同步）',
    lblServerName: '顯示名稱',
    lblServerIp: '源站 IP',
    lblServerCity: '城市 / 區域',
    lblServerLat: '緯度 (Lat)',
    lblServerLon: '經度 (Lon)',
    btnResetDefault: '恢復展示預設',
    btnCancel: '取消',
    btnApply: '儲存並套用',
    inspTitle: 'IP 弧線追蹤與公開情報',
    inspArcPinned: '弧線已高亮聚焦',
    inspFocusArc: '置中弧線',
    inspClose: '結束聚焦',
    inspCopyIpAria: '複製 IP 位址',
    inspCopied: '已複製',
    inspCopyFailed: '複製失敗',
    inspLoading: '正在從公開 IP 情報介面查詢詳細資訊...',
    inspPrivateNote: '該位址屬於內網或 RFC 保留網段，無公網歸屬記錄',
    inspErrorNote: '公開介面暫時無法連線，可直接點擊下方公開網站檢視完整詳情',
    inspGeo: '公開歸屬地',
    inspAsn: '自治系統 ASN',
    inspIsp: '電信商 ISP',
    inspOrg: '所屬機構',
    inspDomainProto: '網域 / 協定',
    inspCoordTz: '座標 / 時區',
    inspSourceProvider: '情報來源',
    inspExternalSites: '公開網站查詢',
    inspBurstMeta: '60s 累計 {req} 包 / {sec}s · {bytes}',
    inspUnknown: '暫無資料',
    weekdays: ['週日', '週一', '週二', '週三', '週四', '週五', '週六'],
  },
  en: {
    pageTitle: 'Traffic Globe · 3D Real-Time Server Traffic & Security Console',
    brandTitle: 'Traffic Globe',
    serverDefaultLabel: 'Origin',
    serverDefaultCity: 'Hong Kong',
    pillSim: 'SIMULATION',
    pillWs: 'LIVE · WSS',
    pillSse: 'LIVE · SSE',
    pillCfSuffix: ' + CF',
    pillConnecting: 'CONNECTING',
    pillError: 'OFFLINE',
    statusInit: 'Initializing 3D telemetry engine...',
    statusSimRunning: 'Demo simulation active · Click "Connect" to paste a One-Key string for live server monitoring',
    statusWsConnecting: 'Connecting to {url}',
    statusWsAuthing: 'TLS established, sending first-frame auth...',
    statusWsAuthed: 'Authenticated · {url}',
    statusWsConnected: 'Connected · {url}',
    statusWsAuthFailed: 'Auth failed (4001): check your Connection Key or Token',
    statusWsErrorRetry: 'Connection lost, scheduling reconnect...',
    statusWsMissingUrl: 'Paste a Quick-Connect Key or enter a WSS endpoint URL',
    statusSseConnecting: 'Connecting SSE · {url}',
    statusSseConnected: 'SSE connected · {url}',
    statusSseErrorRetry: 'SSE interrupted, reconnecting...',
    statusSseMissingUrl: 'Enter a valid SSE endpoint URL',
    statusReconnecting: 'Reconnecting in {sec}s (attempt #{n})...',
    kpiLiveArcs: 'Active (60s)',
    kpiThroughput: 'Rx / Tx',
    kpiThreats1m: 'Threats (1m)',
    kpi24hNodes: '24h Origins',
    btnFocusServer: 'Origin',
    btnFocusServerTitle: 'Smoothly focus camera on origin server',
    btnMinimalView: 'Clean UI',
    btnMinimalViewTitle: 'Toggle minimal view (hide side panels)',
    btnConnectConfig: 'Connect',
    langSelectAria: 'Select display language',
    langAutoOption: 'Auto (Browser)',
    secTelemetry: 'Server Telemetry',
    lblCpu: 'CPU Usage',
    lblMem: 'Memory',
    lblDiskIo: 'Disk I/O',
    lblNetBw: 'NIC Traffic',
    lblRead: 'R',
    lblWrite: 'W',
    lblInbound: 'Rx',
    lblOutbound: 'Tx',
    lblPeak: 'Peak {v} Mbps',
    secViewControls: 'Layers & Camera',
    toggle24hTitle: '24h Aggregated Arcs',
    toggle24hOffMeta: 'Off · {n} origin clusters cached',
    toggle24hOnMeta: 'Showing {n} clusters · {bytes} (24h)',
    toggleRotateTitle: 'Auto-Rotate Globe',
    toggleRotateSub: 'Drag to orbit · Scroll to zoom',
    simIntensityLabel: 'Sim Load',
    simLow: 'Low',
    simNormal: 'Norm',
    simSurge: 'Peak',
    btnDrill: 'Test Burst',
    btnDrillTitle: 'Trigger a simulated threat burst to preview alerts',
    dirFilterLabel: 'Arc Flow',
    dirAll: 'Both',
    dirInbound: '↓ Rx',
    dirOutbound: '↑ Tx',
    legendInbound: 'Receive · IP → Origin (Blue–Violet)',
    legendOutbound: 'Send · Origin → IP (Green–Orange)',
    legendThreat: 'Threat / WAF / Scan / 429 Block',
    tipDirection: 'Direction',
    tipDirInbound: '↓ Receive (Client → Origin)',
    tipDirOutbound: '↑ Send (Origin → Client)',
    secLegend: 'Bidirectional Scale & 60s Decay',
    fadeCaption: 'Transient arcs fade smoothly across 5 opacity stages over 60s',
    tierSmall: 'Light',
    tierMedium: 'Standard',
    tierLarge: 'Elevated',
    tierXlarge: 'Heavy Payload',
    tierThreat: 'Threat / Block',
    tierThreatRange: 'WAF / Scan / 429',
    fadeExpired: 'Faded',
    fadeS1: '0–10s (100%)',
    fadeS2: '10–25s (78%)',
    fadeS3: '25–40s (52%)',
    fadeS4: '40–52s (26%)',
    fadeS5: '52–60s (10%→0)',
    threatKicker: 'Security Posture',
    levelNormal: 'NORMAL',
    levelElevated: 'ELEVATED',
    levelHigh: 'HIGH',
    levelCritical: 'CRITICAL',
    abnormalIps: '{n} flagged IPs',
    chipScanner: 'Scans',
    chipRateFlood: '429 Flood',
    chipAiBot: 'AI Bots',
    chipWafBlock: 'WAF Block',
    secBurst: 'High-Rate / Heavy IPs',
    burstTagCount: '{n} IPs · 60s',
    burstEmpty: 'No high-frequency or heavy-bandwidth source IPs in last 60s',
    burstSteady: 'Sustained',
    burstFlood: '429x{n}',
    burstHeavy: 'Heavy BW',
    burstRapid: 'Rapid Burst',
    burstPktStat: '{req} req/{sec}s · {bytes}',
    burstLatestPrefix: 'Last',
    burstStartPrefix: 'From',
    burstWindowTitle: 'Active window: {start} ~ {end}',
    filterAll: 'All',
    filterThreat: 'Threats',
    filterLarge: '≥1 MB',
    btnPause: 'Pause',
    btnResume: 'Resume',
    feedHint: 'Click any burst IP or event row to spotlight its 3D arc & public IP intel',
    badgeCfEdge: 'CF Edge',
    ttlPersistent: 'Keep-Alive',
    ttlFaded: 'Faded',
    eventTimeTitle: 'Timestamp: {t}',
    footerServerPrefix: '{label} · {ip} · {city} ({coord})',
    footerControlsHint: 'Drag to rotate · Scroll to zoom (adaptive arc width) · Hover nodes to inspect',
    tipLocation: 'Location',
    tipCoords: 'Coords',
    tipRole: 'Role',
    tipRoleValue: 'Monitored Origin Server',
    tipTime: 'Time',
    tipLastActive: 'Last Seen',
    tipSource: 'Source',
    tipSrcCf: 'Cloudflare Edge Block',
    tipSrcOrigin: 'Origin Live Traffic',
    tipRequest: 'Request',
    tipTrafficStatus: 'Size / HTTP',
    tipFadeStage: 'Decay',
    tipRemainSec: '{s}s left',
    tip24hPrefix: '24h Cluster',
    tipTotalTraffic: '24h Volume',
    tipReqThreats: 'Reqs / Threats',
    tipReqThreatsVal: '{req} reqs · {th} threats',
    tipTopPath: 'Top Path',
    reasonScanner: 'Sensitive path / scanner probe ({path})',
    reasonAiBot: 'AI crawler blocked ({ua})',
    reasonWafStatus: 'Policy block (HTTP {code})',
    reasonFlood429: 'Single-IP 429 burst ({n}/min)',
    reasonRate429: 'Rate limit triggered (HTTP 429)',
    reasonServerErr: 'Origin server error (HTTP {code})',
    dlgTitle: 'Server Connection & One-Line Deploy',
    dlgSubtitle: 'Paste a single tgm1_ key from the installer to connect instantly via WSS first-frame auth (zero URL token leak)',
    qkTitle: 'One-Key Quick Connect (Recommended)',
    qkDesc: 'Run the one-line deploy command on your server, then paste the generated tgm1_... key below:',
    qkPlaceholder: 'Paste tgm1_... Quick-Connect Key here',
    qkBtnConnect: 'Connect Now',
    qkBtnCopy: 'Copy Current Key',
    qkCopied: 'Key Copied',
    qkInvalid: 'Invalid key format (must start with tgm1_)',
    qkConnectedToast: 'Key applied — connecting securely...',
    deployBoxSummary: 'One-Line Server Deployment Commands (Linux / macOS / Windows / Cloudflare Auto-Setup)',
    deployLinuxLabel: 'Linux (Ubuntu/Debian/CentOS/Alpine) & macOS:',
    deployCfLabel: 'With Domain + Cloudflare Edge WAF Auto-Setup (auto-discovers Zone & rules):',
    deployWinLabel: 'Windows Server / Windows 10+ (PowerShell):',
    btnCopyCmd: 'Copy',
    cmdCopied: 'Copied',
    manualBoxSummary: 'Manual Advanced Settings (Endpoint / Token / Coordinates)',
    lgdFeed: 'Stream & Authentication',
    lblFeedMode: 'Mode',
    optModeSim: 'Local Demo Simulation',
    optModeWs: 'WebSocket Live Stream (WSS First-Frame Auth · Recommended)',
    optModeSse: 'Server-Sent Events (SSE)',
    lblFeedToken: 'Auth Token',
    phFeedToken: 'Sent inside encrypted WSS first frame, never in URL',
    lblFeedEndpoint: 'WS / SSE Endpoint',
    lgdServer: 'Origin Marker (auto-synced upon live connection)',
    lblServerName: 'Label',
    lblServerIp: 'Server IP',
    lblServerCity: 'City / Region',
    lblServerLat: 'Latitude',
    lblServerLon: 'Longitude',
    btnResetDefault: 'Reset Demo Defaults',
    btnCancel: 'Cancel',
    btnApply: 'Save & Connect',
    inspTitle: 'Arc Spotlight & Public IP Intel',
    inspArcPinned: 'Arc Highlighted',
    inspFocusArc: 'Frame Arc',
    inspClose: 'Dismiss',
    inspCopyIpAria: 'Copy IP address',
    inspCopied: 'Copied',
    inspCopyFailed: 'Copy failed',
    inspLoading: 'Querying public IP intelligence...',
    inspPrivateNote: 'Private or RFC-reserved IP range (no public routing record)',
    inspErrorNote: 'Inline public API unavailable — use the public lookup links below',
    inspGeo: 'Location',
    inspAsn: 'ASN',
    inspIsp: 'ISP',
    inspOrg: 'Organization',
    inspDomainProto: 'Domain / IP',
    inspCoordTz: 'Coords / TZ',
    inspSourceProvider: 'Intel Feed',
    inspExternalSites: 'Public Sites',
    inspBurstMeta: '{req} reqs / {sec}s · {bytes} (60s)',
    inspUnknown: 'N/A',
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
  ja: {
    pageTitle: 'Traffic Globe · 3D リアルタイム通信・セキュリティ監視コンソール',
    brandTitle: 'Traffic Globe',
    serverDefaultLabel: 'サーバー',
    serverDefaultCity: '香港ノード',
    pillSim: 'デモ動作',
    pillWs: 'WSS 接続中',
    pillSse: 'SSE 接続中',
    pillCfSuffix: ' + CF',
    pillConnecting: '接続処理中',
    pillError: '未接続',
    statusInit: '3D テレメトリエンジンを初期化中...',
    statusSimRunning: 'デモ表示中 · 右上の「接続設定」にワンキー文字列を貼り付けて実サーバーを監視できます',
    statusWsConnecting: '接続中: {url}',
    statusWsAuthing: 'TLS確立済み、初回フレーム認証を送信中...',
    statusWsAuthed: '認証済み · {url}',
    statusWsConnected: '接続完了 · {url}',
    statusWsAuthFailed: '認証失敗 (4001): 接続キーまたはトークンを確認してください',
    statusWsErrorRetry: '切断されました。自動再接続を待機中...',
    statusWsMissingUrl: 'ワンキー接続文字列または WSS アドレスを入力してください',
    statusSseConnecting: 'SSE 接続中 · {url}',
    statusSseConnected: 'SSE 接続完了 · {url}',
    statusSseErrorRetry: 'SSE が切断されました。再接続中...',
    statusSseMissingUrl: '有効な SSE アドレスを入力してください',
    statusReconnecting: '{sec}秒後に再接続します ({n}回目)...',
    kpiLiveArcs: '稼働通信 (60s)',
    kpiThroughput: '送受信',
    kpiThreats1m: '直近1m脅威',
    kpi24hNodes: '24h 発信元',
    btnFocusServer: 'サーバーへ',
    btnFocusServerTitle: 'カメラを監視対象サーバーへ移動',
    btnMinimalView: 'シンプル表示',
    btnMinimalViewTitle: '左右パネルを隠して3D地球儀のみ表示',
    btnConnectConfig: '接続設定',
    langSelectAria: '表示言語の切り替え',
    langAutoOption: '自動 (ブラウザ)',
    secTelemetry: 'サーバーリソース状態',
    lblCpu: 'CPU 使用率',
    lblMem: 'メモリ',
    lblDiskIo: 'ディスク I/O',
    lblNetBw: 'NIC 帯域',
    lblRead: '読',
    lblWrite: '書',
    lblInbound: '受信',
    lblOutbound: '送信',
    lblPeak: 'ピーク {v} Mbps',
    secViewControls: '表示レイヤー・操作',
    toggle24hTitle: '24時間集約アークを重ねる',
    toggle24hOffMeta: 'オフ · {n} 拠点をキャッシュ済み',
    toggle24hOnMeta: '{n} 拠点を表示中 · 累計 {bytes}',
    toggleRotateTitle: '地球の自動回転',
    toggleRotateSub: 'ドラッグで回転 · ホイールで拡大縮小',
    simIntensityLabel: 'デモ負荷',
    simLow: '低',
    simNormal: '標準',
    simSurge: '高負荷',
    btnDrill: 'テスト波',
    btnDrillTitle: '模擬的な脅威トラフィックを発生させて表示を確認',
    dirFilterLabel: '通信方向',
    dirAll: '双方向',
    dirInbound: '↓ 受信',
    dirOutbound: '↑ 送信',
    legendInbound: '受信 · IP → サーバー（青〜紫）',
    legendOutbound: '送信 · サーバー → IP（緑〜橙）',
    legendThreat: '脅威 / WAF / 走査 / 429 遮断',
    tipDirection: '方向',
    tipDirInbound: '↓ 受信データ (クライアント → サーバー)',
    tipDirOutbound: '↑ 送信データ (サーバー → クライアント)',
    secLegend: '双方向トラフィックと60秒減衰',
    fadeCaption: '単発通信は60秒かけて5段階の透明度で滑らかにフェードアウトします',
    tierSmall: '軽量通信',
    tierMedium: '通常通信',
    tierLarge: '中〜高通信',
    tierXlarge: '大容量バースト',
    tierThreat: '脅威 / 遮断',
    tierThreatRange: 'WAF / 走査 / 429',
    fadeExpired: '消滅',
    fadeS1: '0–10s (100%)',
    fadeS2: '10–25s (78%)',
    fadeS3: '25–40s (52%)',
    fadeS4: '40–52s (26%)',
    fadeS5: '52–60s (10%→0)',
    threatKicker: 'セキュリティ状況',
    levelNormal: '正常',
    levelElevated: '注意',
    levelHigh: '警戒',
    levelCritical: '高脅威',
    abnormalIps: '異常 IP {n} 件',
    chipScanner: 'スキャン',
    chipRateFlood: '429 過多',
    chipAiBot: 'AI ボット',
    chipWafBlock: 'WAF 遮断',
    secBurst: '高頻度 / 大容量 IP',
    burstTagCount: '{n} 件 · 60s',
    burstEmpty: '直近60秒間に高頻度または大容量の異常通信元はありません',
    burstSteady: '継続送信',
    burstFlood: '429連発({n})',
    burstHeavy: '大容量',
    burstRapid: '高頻度',
    burstPktStat: '{req}件/{sec}s · {bytes}',
    burstLatestPrefix: '最新',
    burstStartPrefix: '開始',
    burstWindowTitle: '通信期間: {start} ~ {end}',
    filterAll: 'すべて',
    filterThreat: '脅威のみ',
    filterLarge: '≥1 MB',
    btnPause: '一時停止',
    btnResume: '再開',
    feedHint: '高頻度 IP やイベントをクリックするとアークを強調表示し公開 IP 情報を照会します',
    badgeCfEdge: 'CF Edge',
    ttlPersistent: '持続接続',
    ttlFaded: '減衰済',
    eventTimeTitle: '発生日時: {t}',
    footerServerPrefix: '{label} · {ip} · {city} ({coord})',
    footerControlsHint: 'ドラッグ回転 · ホイール拡大（線幅自動調整） · ノードにホバーで詳細',
    tipLocation: '所在地',
    tipCoords: '座標',
    tipRole: '役割',
    tipRoleValue: '監視対象オリジンサーバー',
    tipTime: '発生日時',
    tipLastActive: '最終通信',
    tipSource: '取得元',
    tipSrcCf: 'Cloudflare エッジ遮断',
    tipSrcOrigin: 'オリジン実トラフィック',
    tipRequest: 'リクエスト',
    tipTrafficStatus: 'サイズ / HTTP',
    tipFadeStage: '減衰段階',
    tipRemainSec: '残り {s}s',
    tip24hPrefix: '24h 集約',
    tipTotalTraffic: '24h 通信量',
    tipReqThreats: '件数 / 脅威',
    tipReqThreatsVal: '{req} 件 · 脅威 {th} 件',
    tipTopPath: '主要パス',
    reasonScanner: '機密パス・スキャン検知 ({path})',
    reasonAiBot: 'AI クローラー遮断 ({ua})',
    reasonWafStatus: 'ポリシー遮断 (HTTP {code})',
    reasonFlood429: '単一IP 429 バースト ({n}/min)',
    reasonRate429: 'レート制限発動 (HTTP 429)',
    reasonServerErr: 'サーバーエラー応答 (HTTP {code})',
    dlgTitle: 'サーバー接続・ワンコマンド導入',
    dlgSubtitle: '導入スクリプトが出力する tgm1_ キーを貼り付けるだけで即座に暗号化接続できます（URLへのトークン露出なし）',
    qkTitle: 'ワンキー即時接続（推奨）',
    qkDesc: 'サーバーで1行インストールを実行し、表示された tgm1_... キーを下に貼り付けてください：',
    qkPlaceholder: 'tgm1_... ワンキー接続文字列を貼り付け',
    qkBtnConnect: '今すぐ接続',
    qkBtnCopy: '現在のキーをコピー',
    qkCopied: 'コピー完了',
    qkInvalid: 'キー形式が無効です（tgm1_ で始まる文字列を確認してください）',
    qkConnectedToast: 'キーを読み込み、安全な接続を開始しました',
    deployBoxSummary: '1行サーバー導入コマンドを表示（Linux / macOS / Windows / Cloudflare 自動連携）',
    deployLinuxLabel: 'Linux (Ubuntu/Debian/CentOS/Alpine) & macOS:',
    deployCfLabel: 'ドメイン + Cloudflare エッジ WAF 自動設定（Zone・ルール自動検出）:',
    deployWinLabel: 'Windows Server / Windows 10+ (PowerShell):',
    btnCopyCmd: 'コピー',
    cmdCopied: '完了',
    manualBoxSummary: '詳細・手動設定（エンドポイント / トークン / 座標）',
    lgdFeed: 'ストリームと認証',
    lblFeedMode: '動作モード',
    optModeSim: 'ローカルデモ (Simulation)',
    optModeWs: 'WebSocket リアルタイム（初回フレーム認証・推奨）',
    optModeSse: 'Server-Sent Events (SSE)',
    lblFeedToken: '認証トークン',
    phFeedToken: 'WSS 初回フレーム内で暗号化送信（URLには含まれません）',
    lblFeedEndpoint: 'WS / SSE アドレス',
    lgdServer: 'オリジン表示（実接続時にサーバーから自動同期）',
    lblServerName: '表示名',
    lblServerIp: 'サーバー IP',
    lblServerCity: '都市 / 地域',
    lblServerLat: '緯度 (Lat)',
    lblServerLon: '経度 (Lon)',
    btnResetDefault: 'デモ初期値に戻す',
    btnCancel: 'キャンセル',
    btnApply: '保存して接続',
    inspTitle: 'アーク追跡・公開 IP インテリジェンス',
    inspArcPinned: 'アーク強調中',
    inspFocusArc: 'アーク中央',
    inspClose: '閉じる',
    inspCopyIpAria: 'IPアドレスをコピー',
    inspCopied: 'コピー済',
    inspCopyFailed: '失敗',
    inspLoading: '公開 IP データベースから詳細情報を取得中...',
    inspPrivateNote: 'プライベートまたは RFC 予約済みアドレスです',
    inspErrorNote: '公開 API に接続できませんでした。下の公開サイトから詳細を確認できます',
    inspGeo: '所在地',
    inspAsn: 'ASN',
    inspIsp: 'ISP / 回線',
    inspOrg: '組織',
    inspDomainProto: 'ドメイン / IP',
    inspCoordTz: '座標 / TZ',
    inspSourceProvider: '情報ソース',
    inspExternalSites: '公開サイト照会',
    inspBurstMeta: '60s 合計 {req}件/{sec}s · {bytes}',
    inspUnknown: '情報なし',
    weekdays: ['日', '月', '火', '水', '木', '金', '土'],
  },
};

const CITY_TRANSLATIONS: Record<string, Record<LocaleCode, string>> = {
  Beijing: { 'zh-CN': '北京', 'zh-TW': '北京', en: 'Beijing', ja: '北京' },
  Shanghai: { 'zh-CN': '上海', 'zh-TW': '上海', en: 'Shanghai', ja: '上海' },
  Guangzhou: { 'zh-CN': '广州', 'zh-TW': '廣州', en: 'Guangzhou', ja: '広州' },
  Shenzhen: { 'zh-CN': '深圳', 'zh-TW': '深圳', en: 'Shenzhen', ja: '深圳' },
  Hangzhou: { 'zh-CN': '杭州', 'zh-TW': '杭州', en: 'Hangzhou', ja: '杭州' },
  Chengdu: { 'zh-CN': '成都', 'zh-TW': '成都', en: 'Chengdu', ja: '成都' },
  Wuhan: { 'zh-CN': '武汉', 'zh-TW': '武漢', en: 'Wuhan', ja: '武漢' },
  Nanjing: { 'zh-CN': '南京', 'zh-TW': '南京', en: 'Nanjing', ja: '南京' },
  Xian: { 'zh-CN': '西安', 'zh-TW': '西安', en: "Xi'an", ja: '西安' },
  Zhengzhou: { 'zh-CN': '郑州', 'zh-TW': '鄭州', en: 'Zhengzhou', ja: '鄭州' },
  Chongqing: { 'zh-CN': '重庆', 'zh-TW': '重慶', en: 'Chongqing', ja: '重慶' },
  Shenyang: { 'zh-CN': '沈阳', 'zh-TW': '瀋陽', en: 'Shenyang', ja: '瀋陽' },
  Changsha: { 'zh-CN': '长沙', 'zh-TW': '長沙', en: 'Changsha', ja: '長沙' },
  Tokyo: { 'zh-CN': '东京', 'zh-TW': '東京', en: 'Tokyo', ja: '東京' },
  Singapore: { 'zh-CN': '新加坡', 'zh-TW': '新加坡', en: 'Singapore', ja: 'シンガポール' },
  Taipei: { 'zh-CN': '台北', 'zh-TW': '台北', en: 'Taipei', ja: '台北' },
  Seoul: { 'zh-CN': '首尔', 'zh-TW': '首爾', en: 'Seoul', ja: 'ソウル' },
  Seattle: { 'zh-CN': '西雅图', 'zh-TW': '西雅圖', en: 'Seattle', ja: 'シアトル' },
  'Los Angeles': { 'zh-CN': '洛杉矶', 'zh-TW': '洛杉磯', en: 'Los Angeles', ja: 'ロサンゼルス' },
  'San Jose': { 'zh-CN': '圣何塞', 'zh-TW': '聖荷西', en: 'San Jose', ja: 'サンノゼ' },
  Amsterdam: { 'zh-CN': '阿姆斯特丹', 'zh-TW': '阿姆斯特丹', en: 'Amsterdam', ja: 'アムステルダム' },
  Frankfurt: { 'zh-CN': '法兰克福', 'zh-TW': '法蘭克福', en: 'Frankfurt', ja: 'フランクフルト' },
  London: { 'zh-CN': '伦敦', 'zh-TW': '倫敦', en: 'London', ja: 'ロンドン' },
  Moscow: { 'zh-CN': '莫斯科', 'zh-TW': '莫斯科', en: 'Moscow', ja: 'モスクワ' },
  Sydney: { 'zh-CN': '悉尼', 'zh-TW': '雪梨', en: 'Sydney', ja: 'シドニー' },
  'Sao Paulo': { 'zh-CN': '圣保罗', 'zh-TW': '聖保羅', en: 'São Paulo', ja: 'サンパウロ' },
  'Hong Kong': { 'zh-CN': '香港', 'zh-TW': '香港', en: 'Hong Kong', ja: '香港' },
  'New York': { 'zh-CN': '纽约', 'zh-TW': '紐約', en: 'New York', ja: 'ニューヨーク' },
  Tianjin: { 'zh-CN': '天津', 'zh-TW': '天津', en: 'Tianjin', ja: '天津' },
  Suzhou: { 'zh-CN': '苏州', 'zh-TW': '蘇州', en: 'Suzhou', ja: '蘇州' },
  Ningbo: { 'zh-CN': '宁波', 'zh-TW': '寧波', en: 'Ningbo', ja: '寧波' },
  Hefei: { 'zh-CN': '合肥', 'zh-TW': '合肥', en: 'Hefei', ja: '合肥' },
  Qingdao: { 'zh-CN': '青岛', 'zh-TW': '青島', en: 'Qingdao', ja: '青島' },
  Jinan: { 'zh-CN': '济南', 'zh-TW': '濟南', en: 'Jinan', ja: '済南' },
  Fuzhou: { 'zh-CN': '福州', 'zh-TW': '福州', en: 'Fuzhou', ja: '福州' },
  Xiamen: { 'zh-CN': '厦门', 'zh-TW': '廈門', en: 'Xiamen', ja: 'アモイ' },
  Harbin: { 'zh-CN': '哈尔滨', 'zh-TW': '哈爾濱', en: 'Harbin', ja: 'ハルビン' },
  Nanning: { 'zh-CN': '南宁', 'zh-TW': '南寧', en: 'Nanning', ja: '南寧' },
  Wuzhou: { 'zh-CN': '梧州', 'zh-TW': '梧州', en: 'Wuzhou', ja: '梧州' },
  Kunming: { 'zh-CN': '昆明', 'zh-TW': '昆明', en: 'Kunming', ja: '昆明' },
  Guiyang: { 'zh-CN': '贵阳', 'zh-TW': '貴陽', en: 'Guiyang', ja: '貴陽' },
  Taiyuan: { 'zh-CN': '太原', 'zh-TW': '太原', en: 'Taiyuan', ja: '太原' },
  Lanzhou: { 'zh-CN': '兰州', 'zh-TW': '蘭州', en: 'Lanzhou', ja: '蘭州' },
  Urumqi: { 'zh-CN': '乌鲁木齐', 'zh-TW': '烏魯木齊', en: 'Urumqi', ja: 'ウルムチ' },
  Luoyang: { 'zh-CN': '洛阳', 'zh-TW': '洛陽', en: 'Luoyang', ja: '洛陽' },
  Changzhou: { 'zh-CN': '常州', 'zh-TW': '常州', en: 'Changzhou', ja: '常州' },
  Foshan: { 'zh-CN': '佛山', 'zh-TW': '佛山', en: 'Foshan', ja: '仏山' },
  Dongguan: { 'zh-CN': '东莞', 'zh-TW': '東莞', en: 'Dongguan', ja: '東莞' },
  Humen: { 'zh-CN': '虎门', 'zh-TW': '虎門', en: 'Humen', ja: '虎門' },
  "Xi'an": { 'zh-CN': '西安', 'zh-TW': '西安', en: "Xi'an", ja: '西安' },
  'Xi’an': { 'zh-CN': '西安', 'zh-TW': '西安', en: "Xi'an", ja: '西安' },
  Osaka: { 'zh-CN': '大阪', 'zh-TW': '大阪', en: 'Osaka', ja: '大阪' },
  Paris: { 'zh-CN': '巴黎', 'zh-TW': '巴黎', en: 'Paris', ja: 'パリ' },
  Berlin: { 'zh-CN': '柏林', 'zh-TW': '柏林', en: 'Berlin', ja: 'ベルリン' },
  Munich: { 'zh-CN': '慕尼黑', 'zh-TW': '慕尼黑', en: 'Munich', ja: 'ミュンヘン' },
  Toronto: { 'zh-CN': '多伦多', 'zh-TW': '多倫多', en: 'Toronto', ja: 'トロント' },
  Chicago: { 'zh-CN': '芝加哥', 'zh-TW': '芝加哥', en: 'Chicago', ja: 'シカゴ' },
  Dallas: { 'zh-CN': '达拉斯', 'zh-TW': '達拉斯', en: 'Dallas', ja: 'ダラス' },
  Ashburn: { 'zh-CN': '阿什本', 'zh-TW': '阿什本', en: 'Ashburn', ja: 'アッシュバーン' },
  Mumbai: { 'zh-CN': '孟买', 'zh-TW': '孟買', en: 'Mumbai', ja: 'ムンバイ' },
  Dubai: { 'zh-CN': '迪拜', 'zh-TW': '杜拜', en: 'Dubai', ja: 'ドバイ' },
  Melbourne: { 'zh-CN': '墨尔本', 'zh-TW': '墨爾本', en: 'Melbourne', ja: 'メルボルン' },
};

function matchBrowserLocaleTag(tag: string): LocaleCode | null {
  const low = tag.toLowerCase();
  if (low.startsWith('zh-tw') || low.startsWith('zh-hk') || low.startsWith('zh-mo') || low.includes('hant')) {
    return 'zh-TW';
  }
  if (low.startsWith('zh')) return 'zh-CN';
  if (low.startsWith('ja')) return 'ja';
  if (low.startsWith('en')) return 'en';
  return null;
}

export function resolveSystemLocale(): LocaleCode {
  if (typeof navigator !== 'undefined') {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language || 'en'];
    for (const tag of candidates) {
      if (!tag) continue;
      const matched = matchBrowserLocaleTag(tag);
      if (matched) return matched;
    }
  }
  return 'en';
}

function loadLocalePreference(): LocalePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LANG_PREF) as LocalePreference | null;
    if (saved === 'auto' || (saved && saved in DICTS)) return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

let currentPreference: LocalePreference = loadLocalePreference();
let currentLocale: LocaleCode = currentPreference === 'auto' ? resolveSystemLocale() : currentPreference;
const listeners = new Set<(locale: LocaleCode) => void>();

export function getLocale(): LocaleCode {
  return currentLocale;
}

export function getLocalePreference(): LocalePreference {
  return currentPreference;
}

export function setLocalePreference(pref: LocalePreference): void {
  if (pref !== 'auto' && !(pref in DICTS)) return;
  currentPreference = pref;
  try {
    localStorage.setItem(STORAGE_KEY_LANG_PREF, pref);
  } catch {
    // ignore
  }
  const resolved = pref === 'auto' ? resolveSystemLocale() : pref;
  currentLocale = resolved;
  document.documentElement.lang = resolved;
  document.title = DICTS[resolved].pageTitle;
  applyStaticDomI18n();
  for (const fn of listeners) fn(resolved);
}

export function setLocale(next: LocaleCode): void {
  setLocalePreference(next);
}

if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => {
    if (currentPreference === 'auto') {
      const next = resolveSystemLocale();
      if (next !== currentLocale) {
        currentLocale = next;
        applyStaticDomI18n();
        for (const fn of listeners) fn(next);
      }
    }
  });
}

export function onLocaleChange(fn: (locale: LocaleCode) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function dict(): I18nDict {
  return DICTS[currentLocale];
}

export function t<K extends Exclude<keyof I18nDict, 'weekdays'>>(
  key: K,
  vars?: Record<string, string | number>,
): string {
  let str = DICTS[currentLocale][key] as string;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function localizeCity(cityKeyOrName: string): string {
  const hit = CITY_TRANSLATIONS[cityKeyOrName];
  if (hit) return hit[currentLocale];
  return cityKeyOrName;
}

export function applyStaticDomI18n(root: ParentNode = document): void {
  document.documentElement.lang = currentLocale;
  document.title = DICTS[currentLocale].pageTitle;

  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n as Exclude<keyof I18nDict, 'weekdays'>;
    if (key && key in DICTS[currentLocale]) {
      const next = DICTS[currentLocale][key] as string;
      if (node.textContent !== next) node.textContent = next;
    }
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((node) => {
    const key = node.dataset.i18nPlaceholder as Exclude<keyof I18nDict, 'weekdays'>;
    if (key && key in DICTS[currentLocale] && 'placeholder' in node) {
      (node as HTMLInputElement).placeholder = DICTS[currentLocale][key] as string;
    }
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((node) => {
    const key = node.dataset.i18nTitle as Exclude<keyof I18nDict, 'weekdays'>;
    if (key && key in DICTS[currentLocale]) {
      node.title = DICTS[currentLocale][key] as string;
    }
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((node) => {
    const key = node.dataset.i18nAria as Exclude<keyof I18nDict, 'weekdays'>;
    if (key && key in DICTS[currentLocale]) {
      node.setAttribute('aria-label', DICTS[currentLocale][key] as string);
    }
  });
}
