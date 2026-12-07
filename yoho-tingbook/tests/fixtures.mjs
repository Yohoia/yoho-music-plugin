// 从站点接口原样截下来的响应，掐小、留关键字段。长整数（chapterId 等）保留原样，
// 用来验证插件没有在 JSON.parse 里把它们改掉。
export const categoriesJson = JSON.stringify({
  code: 200,
  data: [
    {
      categoryId: 1,
      name: "原创小说",
      subCategories: [
        { categoryId: 4, name: "玄幻奇幻" },
        { categoryId: 6, name: "历史军事" },
      ],
    },
    {
      categoryId: 2,
      name: "曲艺评书",
      subCategories: [
        { categoryId: 12, name: "曲艺" },
        { categoryId: 13, name: "评书" },
      ],
    },
    { categoryId: 3, name: "亲子课堂", subCategories: [{ categoryId: 14, name: "教育" }] },
  ],
});

const book = (id, title, actor, cat, sub) =>
  ({
    bookId: id,
    title,
    author: "原作者",
    dubActor: { actorId: 1674102798808077, name: actor, avatar: "https://image.tingbook.com/a.jpg" },
    category: { categoryId: cat, name: "原创小说", subCategories: sub ? [{ categoryId: sub, name: "科幻悬疑" }] : null },
    cover: `https://image.tingbook.com/tingbook/bookcover/${id}.jpg`,
    description: "简介第一段。",
    chapterCount: 481,
    totalAudioTime: 446918,
  });

export const cover1Json = JSON.stringify({
  code: 200,
  data: {
    category: { categoryId: 1, name: "原创小说", subCategories: [] },
    bookInfo: [book(168447222771501, "黎明医生", "北冥有声", 1, 9), book(5221, "凡人修仙传", "天方工作室", 1, 5)],
  },
});

export const cover2Json = JSON.stringify({
  code: 200,
  data: {
    category: { categoryId: 3, name: "亲子课堂", subCategories: [] },
    bookInfo: [book(36, "中国隋唐五代散文", "天方工作室", 3, 14)],
  },
});

export const cover3Json = JSON.stringify({
  code: 200,
  data: {
    category: { categoryId: 2, name: "曲艺评书", subCategories: [] },
    bookInfo: [book(4484, "亮点三国", "史宪文", 2, 13)],
  },
});

export const rankJson = JSON.stringify({
  code: 200,
  data: { pageIndex: 0, hasMore: true, rank: [book(178108067674701, "从网络神豪开始", "AI-阅小声", 1, 10)] },
});

export const rankPage2Json = JSON.stringify({
  code: 200,
  data: { pageIndex: 1, hasMore: false, rank: [book(178108019674201, "美食供应商", "AI-阅小声", 1, 10)] },
});

export const categoryJson = JSON.stringify({
  code: 200,
  data: { pageIndex: 1, total: 70, bookInfo: [book(178108158333301, "辽东之虎", "AI-阅小起", 1, 6)] },
});

export const detailJson = JSON.stringify({
  code: 200,
  data: {
    bookId: 168447222771501,
    title: "黎明医生",
    author: "机器人瓦力",
    dubActor: { actorId: 1674102798808077, name: "北冥有声", avatar: "https://image.tingbook.com/dubActor.jpg" },
    category: { categoryId: 1, name: "原创小说", subCategories: [{ categoryId: 9, name: "科幻悬疑" }] },
    cover: "https://image.tingbook.com/tingbook/bookcover/1684472220106/768897.jpg",
    description: "欢迎收听《黎明医生》。",
    chapterCount: 481,
    totalAudioTime: 446918,
    lastChapterName: "第481集 终章（完结）",
    sellStatus: 2,
  },
});

export const chaptersJson = JSON.stringify({
  code: 200,
  data: {
    pageIndex: 5,
    total: 3,
    chapterInfo: [
      { id: 16844760405150068, title: "第1集 海底的尖峰", bookId: 168447222771501, sort: 1, audioDuration: 974, sellStatus: 1 },
      { id: 16844760405390085, title: "第2集 泰然手", bookId: 168447222771501, sort: 2, audioDuration: 933, sellStatus: 2 },
      { id: 16844760405630102, title: "第3集 初次救人", bookId: 168447222771501, sort: 3, audioDuration: 0, sellStatus: 1 },
    ],
  },
});

export const audioJson = JSON.stringify({
  code: 200,
  data: {
    id: "16844760405150068",
    bookId: "168447222771501",
    title: "第1集 海底的尖峰",
    cosUrl: "https://node.tingbook.com/audio/16844760405150068.mp3?sign=abc",
    audioDuration: 974,
    fileSize: 38961477,
  },
});

export const audioVipJson = JSON.stringify({ code: 403, msg: "该内容需要会员", data: null });

export const userJson = JSON.stringify({
  code: 200,
  data: {
    ywGuid: "12345678",
    nickName: "听书的人",
    smallAvatar: "https://image.tingbook.com/avatar/123-s.jpg",
    mediumAvatar: "https://image.tingbook.com/avatar/123.jpg",
    bigAvatar: "https://image.tingbook.com/avatar/123-b.jpg",
  },
});

export const hotKeyJson = JSON.stringify({
  code: 200,
  data: { defaultKey: "鬼吹灯", hotKeys: ["将夜", "凡人修仙传", "鬼吹灯之精绝古城"] },
});

// 站点的搜索接口最近常直接 500。
export const searchBrokenJson = JSON.stringify({
  timestamp: "2026-11-30T23:25:04.189+00:00",
  status: 500,
  error: "Internal Server Error",
  path: "/api/search/relevantSearch",
});

export const notFoundJson = JSON.stringify({ code: 400, msg: "参数错误", data: null });

// 书架——我的收听（getListenHistory）与我的收藏（getCollectList）都是 {pageIndex,total,bookInfo}。
const shelfBook = (over) => ({
  bookId: 168447222771501,
  title: "黎明医生",
  dubActor: { name: "北冥有声" },
  cover: "https://image.tingbook.com/tingbook/bookcover/168447222771501.jpg",
  category: { name: "原创小说", subCategories: [{ name: "科幻悬疑" }] },
  chapterCount: 481,
  totalAudioTime: 446400,
  lastChapterName: "第481集 大结局",
  ...over,
});

export const listenJson = JSON.stringify({
  code: 200,
  data: {
    pageIndex: 1,
    total: 2,
    bookInfo: [
      shelfBook({ listenTime: 1700000000000 }),
      shelfBook({ bookId: 178108067674701, title: "从网络神豪开始", dubActor: { name: "小北" }, listenTime: 1690000000000 }),
    ],
  },
});

export const collectJson = JSON.stringify({
  code: 200,
  data: { pageIndex: 1, total: 1, bookInfo: [shelfBook({ bookId: 178108019674201, title: "美食供应商", collectTime: 1700000000000 })] },
});

// 书架空着的时候站点不给 200，而是 20002「找不到有效书籍」。
export const collectEmptyJson = JSON.stringify({ code: 20002, msg: "找不到有效书籍", data: null });

export const listenManyJson = JSON.stringify({
  code: 200,
  data: { pageIndex: 1, total: 45, bookInfo: [shelfBook({ listenTime: 1700000000000 })] },
});
