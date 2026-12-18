/**
 * 시연(DEMO) 데이터 원본. 화면 코드는 이 파일을 읽지 않는다.
 * scripts/seed-demo.ts만 읽어 DB에 isDemo=true로 넣는다(SINGIT_DEMO_MODE=true일 때). 운영 데이터와 섞이지 않는다.
 * 음원은 scripts/gen-test-tones.sh로 직접 생성한 사인파 테스트 톤이다(제3자 권리 없음).
 * SHA-256 값: 음원 파일이 있는 곡은 실제 파일 해시, 없는 곡(1010, 1012)은 시연용 문자열 해시.
 * MR은 필수이고 권리 확인 후 고정된다(D-53): 확인된 곡은 모두 MR이 있다. 1010은 원곡 미리듣기만 없는 상태를 시연하고,
 * 권리 확인 대기 곡 1012는 MR도 없어 운영자가 확인할 수 없는 상태를 시연한다. 시연 MR은 원곡과 같은 테스트 톤이다(1010 제외).
 */
import type { Challenge, Cover, Notice, ProofRecord, Report, Song, User } from "../types";

export const DEMO_MARK = "시연 데이터";

export const DEMO_ME_ID = "u-haneulsu";

export const users: User[] = [
  { id: "u-dalmuri", handle: "dalmuri", name: "달무리", bio: "AI 도구로 트로트와 가요를 만듭니다. 엄마 세대의 노래를 요즘 목소리로 듣고 싶어요." },
  { id: "u-haneulsu", handle: "haneulsu", name: "하늘수", bio: "발라드를 쓰고, 남의 곡도 부릅니다. 창작자이자 가창자." },
  { id: "u-yunseul", handle: "yunseul", name: "윤슬", bio: "기타 한 대로 만든 인디 곡을 올립니다." },
  { id: "u-coderun", handle: "coderun", name: "코드런", bio: "시티팝, 댄스. 밤에 듣기 좋은 곡." },
  { id: "u-saebyeok", handle: "saebyeok3", name: "새벽세시", bio: "R&B와 발라드 사이." },
  { id: "u-mint", handle: "mintvoice", name: "민트보이스", bio: "트로트부터 R&B까지 커버합니다." },
  { id: "u-noeul", handle: "noeulgarak", name: "노을가락", bio: "가요 커버 채널 운영." },
  { id: "u-haru", handle: "haruum", name: "하루음", bio: "출퇴근길에 한 곡씩." },
];

const aiRights = (tool: string) => ({
  origin: "ai" as const,
  aiTool: tool,
  aiPlan: "유료 플랜(상업적 이용 허용 약관, 등록자 진술)",
  licenseNote: "등록자가 생성 당시 플랜과 이용약관을 진술함. SINGIT은 진술 내용을 보증하지 않음.",
  coverTerms: "SNS 커버 게시 허용. 원곡 크레딧 표기 필수. 음원 재판매 금지.",
});

const originalRights = {
  origin: "original" as const,
  licenseNote: "등록자 본인 작사·작곡 진술.",
  coverTerms: "SNS 커버 게시 허용. 원곡 크레딧 표기 필수.",
};

const audio = (n: number) => `/demo-audio/tone-${n}.mp3`;

type SongSeed = Omit<Song, "moderationStatus" | "rightsLog" | "integrity"> & { integrity: Omit<Song["integrity"], "clock"> };

const songSeeds: SongSeed[] = [
  {
    id: "s1001", number: 1001, title: "봄날의 정류장", creatorId: "u-haneulsu", genre: "발라드", voice: "남성 목소리", bpm: 76,
    lyricLine: "버스는 가고 나는 아직 여기 서 있어",
    lyrics: "버스는 가고 나는 아직 여기 서 있어\n벚꽃 지는 정류장 이름을 불러 봐\n다음 차는 언제 와도 괜찮아\n너를 기다린 봄이니까",
    audioUrl: audio(1001), mrUrl: audio(1001), coverPolicy: "open", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "283caa84d9da220e5f5eca718dc8995cde7a645744ac4748093cf34139513373", registeredAt: "2026-11-02T03:12:44Z" },
    createdAt: "2026-11-02T03:12:44Z",
  },
  {
    id: "s1002", number: 1002, title: "네온 산책", creatorId: "u-coderun", genre: "시티팝", voice: "여성 목소리", bpm: 104,
    lyricLine: "신호등이 바뀌면 우리 걸음도 바뀌지",
    lyrics: "신호등이 바뀌면 우리 걸음도 바뀌지\n네온 아래 그림자 둘\n늦은 밤 산책은 끝나지 않아",
    audioUrl: audio(1002), mrUrl: audio(1002), coverPolicy: "open", rightsStatus: "confirmed", rights: aiRights("AI 음악 생성 도구 B"),
    integrity: { sha256: "82741dfad1aec93d6565edb9193077bec2fef37b57ea885b92652cf23bf1419c", registeredAt: "2026-11-05T11:40:02Z" },
    createdAt: "2026-11-05T11:40:02Z",
  },
  {
    id: "s1003", number: 1003, title: "바다로 가는 버스", creatorId: "u-yunseul", genre: "인디", voice: "목소리 무관", bpm: 92,
    lyricLine: "창문을 열면 소금 냄새가 나",
    lyrics: "창문을 열면 소금 냄새가 나\n종점까지 두 시간\n이어폰 한쪽을 너에게",
    audioUrl: audio(1003), mrUrl: audio(1003), coverPolicy: "open", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "1bf77db7585e821f74c635ee988fa396f85ee61c87a65fa1bcb68c7ad51c4516", registeredAt: "2026-11-08T07:03:19Z" },
    createdAt: "2026-11-08T07:03:19Z",
  },
  {
    id: "s1004", number: 1004, title: "할머니의 손편지", creatorId: "u-dalmuri", genre: "트로트", voice: "여성 목소리", bpm: 98,
    lyricLine: "꾹꾹 눌러 쓴 글씨에 봄이 묻었네",
    lyrics: "꾹꾹 눌러 쓴 글씨에 봄이 묻었네\n밥은 먹고 다니냐 그 한 줄에\n나는 또 울고 웃네",
    audioUrl: audio(1004), mrUrl: audio(1004), coverPolicy: "open", rightsStatus: "confirmed", rights: aiRights("AI 음악 생성 도구 A"),
    integrity: { sha256: "cfe2d234a5e17cdc9a63dc36b83404652da0ec54d45752b1d37df8ac0ea324fa", registeredAt: "2026-11-10T02:22:51Z" },
    createdAt: "2026-11-10T02:22:51Z",
  },
  {
    id: "s1005", number: 1005, title: "엄마의 라디오", creatorId: "u-dalmuri", genre: "트로트", voice: "여성 목소리", bpm: 112,
    lyricLine: "지지직 소리 너머 젊은 엄마가 웃네",
    lyrics: "지지직 소리 너머 젊은 엄마가 웃네\n주파수를 돌리면 그해 여름이 와\n사연 하나 노래 하나\n엄마의 라디오는 아직 켜져 있네",
    audioUrl: audio(1005), mrUrl: audio(1005), coverPolicy: "open", rightsStatus: "confirmed", rights: aiRights("AI 음악 생성 도구 A"),
    integrity: { sha256: "226e7cf7305174845de6100d984ce0d36941a6f223f3ee03ff9e480cd9a3f263", registeredAt: "2026-11-12T09:15:30Z" },
    createdAt: "2026-11-12T09:15:30Z",
  },
  {
    id: "s1006", number: 1006, title: "밤의 편의점", creatorId: "u-saebyeok", genre: "R&B", voice: "남성 목소리", bpm: 88,
    lyricLine: "삼각김밥 하나에 오늘을 계산해",
    lyrics: "삼각김밥 하나에 오늘을 계산해\n형광등 아래 우린 다 조금 지쳤지\n어서 오세요, 그 말이 좋아서",
    audioUrl: audio(1006), mrUrl: audio(1006), coverPolicy: "closed", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "48a0775f0c31627f70813673343d739e10c9067584cedaa8845650d331f462bd", registeredAt: "2026-11-14T15:48:09Z" },
    createdAt: "2026-11-14T15:48:09Z",
  },
  {
    id: "s1007", number: 1007, title: "첫눈 예보", creatorId: "u-haneulsu", genre: "발라드", voice: "여성 목소리", bpm: 72,
    lyricLine: "내일은 첫눈이 온대, 그 말만 몇 번째",
    lyrics: "내일은 첫눈이 온대, 그 말만 몇 번째\n우산은 두고 나와\n눈이 오면 전화할게",
    audioUrl: audio(1007), mrUrl: audio(1007), coverPolicy: "open", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "86af9d880e77630fd87642eaa7bb4ca4de560ea1709447789ff3feb892c75feb", registeredAt: "2026-11-20T01:30:00Z" },
    createdAt: "2026-11-20T01:30:00Z",
  },
  {
    id: "s1008", number: 1008, title: "골목 끝 세탁소", creatorId: "u-yunseul", genre: "인디", voice: "남성 목소리", bpm: 96,
    lyricLine: "주인 없는 셔츠들이 바람에 흔들려",
    lyrics: "주인 없는 셔츠들이 바람에 흔들려\n찾아가지 않은 이름표\n골목 끝 세탁소엔 아직 불이 켜져",
    audioUrl: audio(1008), mrUrl: audio(1008), coverPolicy: "open", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "6c81db8d4f939d5bb58e9f25d358ed5d7b7027a0bdbbdee6d95714ef6c450c53", registeredAt: "2026-11-22T06:12:41Z" },
    createdAt: "2026-11-22T06:12:41Z",
  },
  {
    id: "s1009", number: 1009, title: "달리는 동화", creatorId: "u-coderun", genre: "댄스", voice: "목소리 무관", bpm: 124,
    lyricLine: "책장을 넘기면 우리가 주인공",
    lyrics: "책장을 넘기면 우리가 주인공\n마지막 페이지까지 달려\n해피엔딩은 우리가 써",
    audioUrl: audio(1009), mrUrl: audio(1009), coverPolicy: "open", rightsStatus: "confirmed", rights: aiRights("AI 음악 생성 도구 B"),
    integrity: { sha256: "0e255f7b67cd1a5f5c92e239d30ccd94b4c4aa591b37bb12a7c29d6d1a8b1c04", registeredAt: "2026-11-25T12:00:12Z" },
    createdAt: "2026-11-25T12:00:12Z",
  },
  {
    id: "s1010", number: 1010, title: "소나기 정거장", creatorId: "u-saebyeok", genre: "발라드", voice: "남성 목소리", bpm: 80,
    lyricLine: "우산 하나에 어깨 하나씩 젖어",
    lyrics: "우산 하나에 어깨 하나씩 젖어\n소나기가 그치면 우리도 그칠까",
    audioUrl: null, mrUrl: audio(1010), coverPolicy: "open", rightsStatus: "confirmed", rights: originalRights,
    integrity: { sha256: "b1d0483157018a6d370be5365f73ee390335838e77957252ffa3e246e1f3ebd7", registeredAt: "2026-11-28T04:44:44Z" },
    createdAt: "2026-11-28T04:44:44Z",
  },
  {
    id: "s1011", number: 1011, title: "은하 철길", creatorId: "u-coderun", genre: "시티팝", voice: "여성 목소리", bpm: 118,
    lyricLine: "마지막 열차는 별 사이로 달려",
    lyrics: "마지막 열차는 별 사이로 달려\n창밖은 온통 은빛\n내릴 역은 정하지 않았어",
    audioUrl: audio(1011), mrUrl: audio(1011), coverPolicy: "open", rightsStatus: "confirmed", rights: aiRights("AI 음악 생성 도구 B"),
    integrity: { sha256: "3a05f968b9193df705b22efbf93afc1b234b42bd476a72724115603063eaf887", registeredAt: "2026-12-01T08:08:08Z" },
    createdAt: "2026-12-01T08:08:08Z",
  },
  {
    id: "s1012", number: 1012, title: "거꾸로 타는 그네", creatorId: "u-haneulsu", genre: "댄스", voice: "목소리 무관", bpm: 128,
    lyricLine: "하늘이 발밑에 있던 날",
    lyrics: "하늘이 발밑에 있던 날\n거꾸로 타는 그네",
    audioUrl: null, mrUrl: null, coverPolicy: "open", rightsStatus: "pending",
    rights: { origin: "ai", aiTool: "AI 음악 생성 도구 A", aiPlan: "확인 필요", licenseNote: "생성 당시 플랜 증빙 미제출 — 권리 확인 전 비공개.", coverTerms: "권리 확인 후 설정" },
    integrity: { sha256: "43d0b6356fc859a5ae147793dc7b3456429ef7a1efcd91b07de72f192a861f31", registeredAt: "2026-12-10T10:10:10Z" },
    createdAt: "2026-12-10T10:10:10Z",
  },
];

export const songs: Song[] = songSeeds.map((s) => ({
  ...s,
  moderationStatus: "active",
  // 시연 fixture의 등록시각은 고정값이다(서버 기록 아님)
  integrity: { ...s.integrity, clock: "demo-fixture" },
  rightsLog:
    s.rightsStatus === "pending"
      ? [{ at: s.integrity.registeredAt, actor: "시스템(시연)", from: null, to: "pending", reason: "등록 접수. 생성 당시 플랜 증빙이 제출되지 않아 확인 대기" }]
      : [{ at: s.integrity.registeredAt, actor: "운영자(시연)", from: "pending", to: "confirmed", reason: "등록 진술 확인, 공개" }],
}));

let coverSeq = 0;
const cover = (songId: string, singerId: string, platform: Cover["platform"], createdAt: string, extra: Partial<Cover> = {}): Cover => {
  coverSeq += 1;
  const id = `c${String(coverSeq).padStart(3, "0")}`;
  // 시연용 가상 주소. 실제 영상이 아니므로 화면에서 링크로 열지 않는다(source: "fixture").
  const url =
    platform === "youtube" ? `https://www.youtube.com/watch?v=${`DEMO${id}`.padEnd(11, "0")}` :
    platform === "instagram" ? `https://www.instagram.com/reel/DEMO${id}/` :
    `https://www.tiktok.com/@demo/video/1000${coverSeq}`;
  return { id, songId, singerId, url, platform, status: "valid", note: "", createdAt, source: "fixture", ...extra };
};

export const covers: Cover[] = [
  cover("s1005", "u-mint", "youtube", "2026-11-15T10:00:00Z", { challengeId: "ch1", note: "원키 그대로 불렀어요." }),
  cover("s1005", "u-noeul", "instagram", "2026-11-16T12:30:00Z", { challengeId: "ch1" }),
  cover("s1005", "u-haneulsu", "tiktok", "2026-11-18T09:20:00Z", { challengeId: "ch1", note: "후렴만 짧게." }),
  cover("s1005", "u-haru", "youtube", "2026-11-21T22:10:00Z", { challengeId: "ch1" }),
  cover("s1005", "u-yunseul", "instagram", "2026-11-25T14:00:00Z"),
  cover("s1005", "u-coderun", "tiktok", "2026-11-26T14:00:00Z", { status: "reported", note: "신고 접수되어 검토 중" }),
  cover("s1001", "u-mint", "youtube", "2026-11-04T10:00:00Z"),
  cover("s1001", "u-haru", "instagram", "2026-11-06T10:00:00Z"),
  cover("s1001", "u-noeul", "youtube", "2026-11-09T10:00:00Z"),
  cover("s1002", "u-haneulsu", "youtube", "2026-11-07T10:00:00Z"),
  cover("s1004", "u-noeul", "youtube", "2026-11-12T10:00:00Z"),
  cover("s1004", "u-mint", "tiktok", "2026-11-13T10:00:00Z"),
  cover("s1006", "u-mint", "youtube", "2026-11-16T10:00:00Z", { challengeId: "ch3" }),
  cover("s1006", "u-haru", "instagram", "2026-11-17T10:00:00Z", { challengeId: "ch3" }),
  cover("s1006", "u-haneulsu", "youtube", "2026-11-18T10:00:00Z", { challengeId: "ch3" }),
  cover("s1006", "u-noeul", "tiktok", "2026-11-19T10:00:00Z", { challengeId: "ch3" }),
  cover("s1010", "u-mint", "youtube", "2026-11-30T10:00:00Z"),
  // 홈 기본 필터(첫 커버 대기)가 원본 시안처럼 1007·1008·1009만 보이도록
  cover("s1003", "u-haru", "instagram", "2026-11-10T10:00:00Z"),
  cover("s1011", "u-noeul", "youtube", "2026-12-03T10:00:00Z"),
];

export const challenges: Challenge[] = [
  {
    id: "ch1", songId: "s1005", ownerId: "u-dalmuri", title: "엄마의 라디오, 첫 무대를 찾습니다",
    description: "엄마 세대의 트로트를 지금 목소리로. 후렴만 불러도 좋아요. 원곡 크레딧을 꼭 적어 주세요.",
    rewardOffer: "선정작 음원 크레딧 표기와 창작자가 직접 보내는 감사 선물",
    deadline: "2027-01-31T14:59:59Z", status: "open", selectedCoverIds: [], rewardConfirmedByParties: false,
  },
  {
    id: "ch2", songId: "s1007", ownerId: "u-haneulsu", title: "첫눈 예보 겨울 커버",
    description: "첫눈이 오는 날 올릴 커버를 모읍니다.",
    rewardOffer: null, deadline: "2027-02-15T14:59:59Z", status: "draft", selectedCoverIds: [], rewardConfirmedByParties: false,
  },
  {
    id: "ch3", songId: "s1006", ownerId: "u-saebyeok", title: "밤의 편의점, 당신의 해석",
    description: "R&B를 내 방식대로. 편곡 자유.",
    rewardOffer: "선정작을 창작자 채널에서 소개", deadline: "2026-12-05T14:59:59Z", status: "selected",
    selectedCoverIds: ["c013"], rewardConfirmedByParties: true,
  },
  {
    id: "ch4", songId: "s1004", ownerId: "u-dalmuri", title: "할머니의 손편지 낭독 커버",
    description: "노래 대신 낭독도 받습니다.", rewardOffer: null, deadline: "2026-12-12T14:59:59Z",
    status: "closed", selectedCoverIds: [], rewardConfirmedByParties: false,
  },
  {
    id: "ch5", songId: "s1002", ownerId: "u-coderun", title: "네온 산책 듀엣",
    description: "일정 문제로 취소된 챌린지입니다.", rewardOffer: null, deadline: "2026-12-20T14:59:59Z",
    status: "cancelled", selectedCoverIds: [], rewardConfirmedByParties: false,
  },
];

export const notices: Notice[] = [
  { id: "n1", kind: "cover", text: "민트보이스님이 '봄날의 정류장' 커버를 등록했어요.", href: "/songs/s1001", createdAt: "2026-12-13T09:00:00Z", read: false },
  { id: "n2", kind: "challenge", text: "'엄마의 라디오' 챌린지 마감이 48일 남았어요.", href: "/challenges/ch1", createdAt: "2026-12-12T09:00:00Z", read: false },
  { id: "n3", kind: "system", text: "'거꾸로 타는 그네'는 권리 확인 전이라 공개되지 않았어요. 생성 당시 플랜 정보를 보완해 주세요.", href: "/my", createdAt: "2026-12-10T10:12:00Z", read: true },
];

export const reports: Report[] = [
  {
    id: "r1", target: { type: "cover", id: "c006" }, reason: "권리 침해", detail: "원곡 크레딧이 빠져 있어요.",
    status: "reviewing", origin: "user", appealText: null, createdAt: "2026-11-27T01:00:00Z",
    log: [
      { at: "2026-11-27T01:00:00Z", actor: "신고자", action: "신고 접수" },
      { at: "2026-11-27T03:20:00Z", actor: "운영자 A", action: "검토 시작, 커버 등록자에게 소명 요청" },
    ],
  },
  {
    id: "r2", target: { type: "song", id: "s1012" }, reason: "권리 침해", detail: "내부 동일 해시 경고 — 동일 파일이 다른 계정에 등록됨",
    status: "received", origin: "system", appealText: null, createdAt: "2026-12-10T10:11:00Z",
    log: [{ at: "2026-12-10T10:11:00Z", actor: "시스템", action: "동일 해시 중복 경고 생성 (권리 판정 아님)" }],
  },
];

export const proofs: ProofRecord[] = [
  { id: "p1", songId: "s1001", kind: "basic", sha256: songs[0].integrity.sha256, registeredAt: songs[0].integrity.registeredAt, note: "기본 기록: 모든 음원에 자동 기록" },
  { id: "p2", songId: "s1007", kind: "basic", sha256: songs[6].integrity.sha256, registeredAt: songs[6].integrity.registeredAt, note: "기본 기록: 모든 음원에 자동 기록" },
  { id: "p3", songId: "s1007", kind: "test-certificate", sha256: songs[6].integrity.sha256, registeredAt: songs[6].integrity.registeredAt, note: "TEST 증명서 — 결제·외부 타임스탬프 미연동" },
];

/** 홈 시연 기본 선택곡 (원본 시안과 동일) */
export const DEFAULT_SELECTED_SONG_ID = "s1005";
