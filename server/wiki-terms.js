// 中文维基词表：种子词 + 常见词黑名单 + 批量解析（仅构建期调用 API）

export const WIKI_SEED_TERMS = [
  // 逆向 / 二进制
  "逆向工程", "反编译", "反汇编", "调试器", "断点", "指令集架构", "汇编语言", "字节码",
  "虚拟机", "即时编译", "混淆", "加壳", "虚拟机保护", "控制流平坦化", "符号执行", "模糊测试",
  "栈溢出", "缓冲区溢出", "堆溢出", "返回导向编程", "内存破坏", "漏洞", "零日漏洞",
  "动态链接", "静态链接", "可执行文件", "目标文件", "链接器", "加载器", "系统调用",
  "内核", "驱动程序", "进程", "线程", "虚拟内存", "分页", "内存管理单元",
  // 协议 / 网络
  "传输控制协议", "用户数据报协议", "QUIC", "TLS", "HTTPS", "HTTP/2", "DNS",
  "网际协议", "IPv6", "路由", "网络地址转换", "防火墙", "代理服务器", "SOCKS",
  "内容分发网络", "负载均衡", "反向代理", "握手", "拥塞控制", "多路复用",
  "WebSocket", "gRPC", "远程过程调用", "序列化", "JSON", "Protocol Buffers",
  // Web / 基础设施
  "React", "JavaScript", "TypeScript", "Node.js", "Nginx", "SQLite", "PostgreSQL",
  "Redis", "Docker", "Kubernetes", "Linux", "Git", "GitHub", "持续集成",
  "持续交付", "单元测试", "集成测试", "静态分析", "代码审查", "微服务",
  "关系数据库", "索引", "事务", "缓存", "消息队列", "对象存储", "内容安全策略",
  "跨站脚本", "跨站请求伪造", "同源策略", "OAuth", "OpenID Connect", "JSON Web Token",
  "公钥密码学", "对称密钥加密", "哈希函数", "数字签名", "证书颁发机构",
  // 图形 / 交互
  "圆角", "贝塞尔曲线", "超椭圆", "光栅化", "着色器", "WebGL", "WebGPU",
  "用户界面设计", "无障碍", "响应式网页设计",
];

export const WIKI_DEFAULT_BLOCKLIST = [
  "系统", "问题", "项目", "中国", "世界", "时间", "方法", "技术", "数据", "信息",
  "网络", "软件", "硬件", "程序", "代码", "设计", "用户", "公司", "产品", "服务",
  "平台", "应用", "功能", "内容", "文件", "设备", "工具", "模式", "结构", "过程",
  "状态", "结果", "方式", "管理", "开发", "测试", "发布", "支持", "版本", "页面",
  "文章", "博客", "网站", "浏览器", "服务器", "客户端", "接口", "协议", "标准",
];

export const WIKI_MANUAL_ALIASES = {
  "贝塞尔曲线": "貝茲曲線",
  "超椭圆": "超橢圓",
};

const API = "https://zh.wikipedia.org/w/api.php";
const UA = "SailsSiteWikiBuilder/1 (https://sails.oxygenai.top)";

async function queryTitles(titles) {
  const url = new URL(API);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("redirects", "1");
  url.searchParams.set("prop", "pageprops");
  url.searchParams.set("titles", titles.join("|"));
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`wiki api ${res.status}`);
  return res.json();
}

export async function resolveWikiTerms(terms = WIKI_SEED_TERMS) {
  const resolved = [];
  const missing = [];
  const aliasTerms = [...new Set(
    terms.filter((term) => Object.hasOwn(WIKI_MANUAL_ALIASES, term)),
  )];
  const regularTerms = terms.filter(
    (term) => !Object.hasOwn(WIKI_MANUAL_ALIASES, term),
  );
  for (let index = 0; index < regularTerms.length; index += 40) {
    const batch = regularTerms.slice(index, index + 40);
    const data = await queryTitles(batch);
    const redirectMap = new Map(
      (data?.query?.redirects ?? []).map((item) => [item.from, item.to]),
    );
    for (const page of data?.query?.pages ?? []) {
      if (page.missing) {
        missing.push(page.title);
        continue;
      }
      if (page.pageprops?.disambiguation !== undefined) continue;
      const original = [...redirectMap.entries()].find(([, to]) => to === page.title)?.[0] ?? page.title;
      resolved.push({
        term: original,
        pageTitle: page.title,
        pageId: page.pageid ?? null,
        priority: 0,
      });
    }
  }
  const aliasTitles = [...new Set(
    aliasTerms.map((term) => WIKI_MANUAL_ALIASES[term]),
  )];
  for (let index = 0; index < aliasTitles.length; index += 40) {
    const batch = aliasTitles.slice(index, index + 40);
    const data = await queryTitles(batch);
    const pages = new Map(
      (data?.query?.pages ?? [])
        .filter((page) => !page.missing && page.pageprops?.disambiguation === undefined)
        .map((page) => [page.title, page]),
    );
    for (const term of aliasTerms) {
      const page = pages.get(WIKI_MANUAL_ALIASES[term]);
      if (!page) {
        missing.push(term);
        continue;
      }
      resolved.push({
        term,
        pageTitle: page.title,
        pageId: page.pageid ?? null,
        priority: 1,
      });
    }
  }
  return { resolved, missing };
}
