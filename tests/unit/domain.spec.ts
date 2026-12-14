import { expect, test } from "@playwright/test";
import { challenges, covers, songs } from "../../src/lib/demo/fixtures";
import {
  applyChallengeEdit,
  checkChallengeEntry,
  coverState,
  deadlineToKstDate,
  filterSongs,
  formatDate,
  hiddenReason,
  isAcceptingEntries,
  isPastDeadline,
  isPublic,
  kstDateToDeadline,
  safeFileName,
  sniffAudio,
  transitionChallenge,
  validateAudioFile,
  validateSnsUrl,
  voiceCount,
} from "../../src/lib/domain";

const song = (id: string) => songs.find((s) => s.id === id)!;
const ch = (id: string) => challenges.find((c) => c.id === id)!;
/** 날짜 경계 테스트는 고정 시각을 쓴다: 2026-12-14 12:00 KST */
const NOW = Date.parse("2026-12-14T12:00:00+09:00");

test.describe("목소리 N", () => {
  test("1005번은 유효 커버 5개 (신고 검토 중 1개 제외) — 원본 시안과 일치", () => {
    expect(voiceCount("s1005", covers)).toBe(5);
  });
  test("커버가 없으면 첫 커버 대기, 모집 마감 곡은 closed", () => {
    expect(coverState(song("s1007"), covers)).toBe("waiting-first");
    expect(coverState(song("s1006"), covers)).toBe("closed");
    expect(coverState(song("s1001"), covers)).toBe("recruiting");
  });
  test("첫 커버가 등록되면 상태가 recruiting으로 바뀐다", () => {
    const next = [...covers, { ...covers[0], id: "x", songId: "s1007" }];
    expect(coverState(song("s1007"), next)).toBe("recruiting");
  });
  test("권리 미확인 곡은 공개 목록에서 빠진다", () => {
    expect(filterSongs(songs, covers, "all").some((s) => s.id === "s1012")).toBe(false);
  });
  test("홈 기본 필터(첫 커버 대기)에 원본 시안의 1007·1008·1009가 들어 있다", () => {
    const nums = filterSongs(songs, covers, "waiting-first").map((s) => s.number);
    expect(nums).toEqual([1007, 1008, 1009]);
  });
});

test.describe("챌린지 상태 전이", () => {
  test("허용된 전이", () => {
    const r = transitionChallenge(ch("ch2"), "open", "u-haneulsu", { now: NOW });
    expect(r.ok && r.next.status).toBe("open");
  });
  test("소유자가 아니면 거부", () => {
    const r = transitionChallenge(ch("ch1"), "closed", "u-haneulsu");
    expect(r.ok).toBe(false);
  });
  test("draft에서 바로 selected 불가", () => {
    expect(transitionChallenge(ch("ch2"), "selected", "u-haneulsu").ok).toBe(false);
  });
  test("종료 상태에서 전이 불가", () => {
    expect(transitionChallenge(ch("ch3"), "open", "u-saebyeok").ok).toBe(false);
    expect(transitionChallenge(ch("ch5"), "open", "u-coderun").ok).toBe(false);
  });
  test("선정은 해당 챌린지의 유효 참여작만", () => {
    const c = ch("ch4");
    expect(transitionChallenge(c, "selected", c.ownerId, { selectedCoverIds: [], validCoverIds: ["a"] }).ok).toBe(false);
    expect(transitionChallenge(c, "selected", c.ownerId, { selectedCoverIds: ["zzz"], validCoverIds: ["a"] }).ok).toBe(false);
    const ok = transitionChallenge(c, "selected", c.ownerId, { selectedCoverIds: ["a"], validCoverIds: ["a"] });
    expect(ok.ok && ok.next.selectedCoverIds).toEqual(["a"]);
  });
});

test.describe("SNS URL 검증 (A11: 영상 하나의 주소만)", () => {
  for (const [good, normalized] of [
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ&si=track&t=10", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "https://youtu.be/dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["https://www.instagram.com/reel/C1a2B3c4D5e/", "https://www.instagram.com/reel/C1a2B3c4D5e/"],
    ["https://instagram.com/reels/C1a2B3c4D5e", "https://www.instagram.com/reel/C1a2B3c4D5e/"],
    ["https://www.instagram.com/p/C1a2B3c4D5e/", "https://www.instagram.com/p/C1a2B3c4D5e/"],
    ["https://www.tiktok.com/@singer.kr/video/7300000000000000000", "https://www.tiktok.com/@singer.kr/video/7300000000000000000"],
    ["https://vm.tiktok.com/ZMabc123/", "https://vm.tiktok.com/ZMabc123/"],
  ]) {
    test(`허용: ${good}`, () => {
      const r = validateSnsUrl(good);
      expect(r.ok && r.normalized).toBe(normalized);
    });
  }
  for (const [bad, why] of [
    ["http://www.youtube.com/watch?v=dQw4w9WgXcQ", "https only"],
    ["https://evil.example.com/watch", "host"],
    ["https://youtube.com.evil.com/x", "suffix trick"],
    ["https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ", "credentials"],
    ["https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ", "port"],
    ["https://127.0.0.1/x", "ip"],
    ["javascript:alert(1)", "scheme"],
    ["https://www.youtube.com/", "channel root"],
    ["https://www.youtube.com/@AuditChannel", "YouTube 채널(검수 재현값)"],
    ["https://www.youtube.com/channel/UC1234567890", "YouTube 채널 ID"],
    ["https://www.youtube.com/playlist?list=PL123", "재생목록"],
    ["https://www.youtube.com/results?search_query=singit", "검색"],
    ["https://www.youtube.com/watch?v=short", "영상 ID 형식 오류"],
    ["https://youtu.be/", "ID 없음"],
    ["https://www.instagram.com/singer.kr/", "Instagram 프로필"],
    ["https://www.tiktok.com/@singer.kr", "TikTok 프로필"],
    ["https://www.tiktok.com/@singer.kr/video/abc", "TikTok 영상 번호 아님"],
    ["", "empty"],
  ]) {
    test(`거부(${why}): ${bad}`, () => expect(validateSnsUrl(bad).ok).toBe(false));
  }
});

test.describe("마감 시각 (A03/A04)", () => {
  test("고른 날짜의 한국시간 23:59:59를 UTC로 저장한다", () => {
    const r = kstDateToDeadline("2027-01-31");
    expect(r.ok && r.iso).toBe("2027-01-31T14:59:59.000Z");
    expect(deadlineToKstDate("2027-01-31T14:59:59.000Z")).toBe("2027-01-31");
    expect(formatDate("2026-11-21T22:10:00Z")).toBe("2026.11.22"); // 한국시간 날짜로 표시
  });
  test("빈 값·없는 날짜·형식 오류는 예외 없이 오류를 돌려준다", () => {
    for (const v of ["", "2027-02-30", "2027-13-01", "27-1-1", "abc"]) expect(kstDateToDeadline(v).ok).toBe(false);
  });
  test("마감 시각 경계: 정각까지는 받고 1ms 뒤부터 받지 않는다", () => {
    const c = ch("ch1");
    const t = Date.parse(c.deadline);
    expect(isPastDeadline(c, t)).toBe(false);
    expect(isPastDeadline(c, t + 1)).toBe(true);
    expect(isAcceptingEntries(c, t + 1)).toBe(false);
    expect(isAcceptingEntries(c, NOW)).toBe(true);
  });
  test("지난 마감일로는 공개할 수 없다", () => {
    const past = { ...ch("ch2"), deadline: "2020-01-01T14:59:59.000Z" };
    expect(transitionChallenge(past, "open", "u-haneulsu", { now: NOW }).ok).toBe(false);
  });
});

test.describe("챌린지 참여 검증 (A01/A04)", () => {
  test("열린 챌린지, 같은 곡, 기한 전이면 참여 가능", () => {
    expect(checkChallengeEntry(challenges, "ch1", "s1005", NOW).ok).toBe(true);
  });
  test("다른 곡·취소·마감·초안·없는 ID·기한 지남은 거부", () => {
    expect(checkChallengeEntry(challenges, "ch1", "s1001", NOW).ok).toBe(false);
    expect(checkChallengeEntry(challenges, "ch5", "s1002", NOW).ok).toBe(false);
    expect(checkChallengeEntry(challenges, "ch4", "s1004", NOW).ok).toBe(false);
    expect(checkChallengeEntry(challenges, "ch2", "s1007", NOW).ok).toBe(false);
    expect(checkChallengeEntry(challenges, "nope", "s1005", NOW).ok).toBe(false);
    expect(checkChallengeEntry(challenges, "ch1", "s1005", Date.parse(ch("ch1").deadline) + 1).ok).toBe(false);
  });
});

test.describe("챌린지 수정 규칙 (A09)", () => {
  test("초안은 제목·설명·보상·마감일을 바꿀 수 있다", () => {
    const r = applyChallengeEdit(ch("ch2"), { title: "새 제목", description: "d", rewardOffer: "감사 선물", deadlineDate: "2027-03-01" }, "u-haneulsu", NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.next.title).toBe("새 제목");
      expect(r.next.rewardOffer).toBe("감사 선물");
      expect(r.next.deadline).toBe("2027-03-01T14:59:59.000Z");
    }
  });
  test("모집 중에는 제목·보상 변경과 마감 단축을 거부하고 연장만 허용", () => {
    const c = ch("ch1");
    expect(applyChallengeEdit(c, { title: "바꾼 제목" }, c.ownerId, NOW).ok).toBe(false);
    expect(applyChallengeEdit(c, { rewardOffer: "현금" }, c.ownerId, NOW).ok).toBe(false);
    expect(applyChallengeEdit(c, { deadlineDate: "2027-01-15" }, c.ownerId, NOW).ok).toBe(false);
    const ok = applyChallengeEdit(c, { description: "연장해요", deadlineDate: "2027-02-10" }, c.ownerId, NOW);
    expect(ok.ok && ok.next.deadline).toBe("2027-02-10T14:59:59.000Z");
  });
  test("마감일을 그대로 두고 설명만 고치면 성공한다: 같은 시각의 표기 차이(Z / .000Z)를 단축으로 보지 않는다 (재검수 R02)", () => {
    const c = ch("ch1");
    expect(c.deadline).toBe("2027-01-31T14:59:59Z"); // fixture는 소수초 없는 표기
    for (const deadline of ["2027-01-31T14:59:59Z", "2027-01-31T14:59:59.000Z"]) {
      const r = applyChallengeEdit({ ...c, deadline }, { description: "수정 설명", deadlineDate: "2027-01-31" }, c.ownerId, NOW);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.next.description).toBe("수정 설명");
        expect(r.next.deadline).toBe(deadline); // 바꾸지 않은 마감은 저장값 그대로
      }
    }
    // 단축은 여전히 거부, 연장은 허용
    expect(applyChallengeEdit(c, { description: "x", deadlineDate: "2027-01-30" }, c.ownerId, NOW).ok).toBe(false);
    const ext = applyChallengeEdit(c, { description: "x", deadlineDate: "2027-02-01" }, c.ownerId, NOW);
    expect(ext.ok && ext.next.deadline).toBe("2027-02-01T14:59:59.000Z");
  });
  test("마감이 이미 지난 모집 중 챌린지도 날짜를 그대로 두면 설명은 고칠 수 있다", () => {
    const c = ch("ch1");
    const after = Date.parse("2027-02-01T00:00:01+09:00");
    const r = applyChallengeEdit(c, { description: "늦은 공지", deadlineDate: "2027-01-31" }, c.ownerId, after);
    expect(r.ok && r.next.deadline).toBe(c.deadline);
    // 지난 날짜로 '바꾸는' 것은 여전히 거부
    expect(applyChallengeEdit(c, { deadlineDate: "2027-02-01" }, c.ownerId, Date.parse("2027-02-03T00:00:00+09:00")).ok).toBe(false);
  });
  test("빈 날짜·과거 날짜·비소유자·종료 상태는 거부", () => {
    expect(applyChallengeEdit(ch("ch2"), { deadlineDate: "" }, "u-haneulsu", NOW).ok).toBe(false);
    expect(applyChallengeEdit(ch("ch2"), { deadlineDate: "2020-01-01" }, "u-haneulsu", NOW).ok).toBe(false);
    expect(applyChallengeEdit(ch("ch2"), { title: "x" }, "u-mint", NOW).ok).toBe(false);
    expect(applyChallengeEdit(ch("ch3"), { description: "x" }, "u-saebyeok", NOW).ok).toBe(false);
  });
});

test.describe("공개 규칙 (A02)", () => {
  test("게시중단은 권리 상태와 별개로 비공개 처리된다", () => {
    const s = { ...song("s1002"), moderationStatus: "taken-down" as const };
    expect(isPublic(s)).toBe(false);
    expect(hiddenReason(s)).toBe("taken-down");
    expect(filterSongs([s], covers, "all")).toEqual([]);
    expect(hiddenReason({ ...song("s1012"), rightsStatus: "rejected" })).toBe("rights-rejected");
    expect(hiddenReason(song("s1005"))).toBeNull();
  });
});

test.describe("업로드 파일 검증", () => {
  const bytes = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  test("매직바이트 판별", () => {
    expect(sniffAudio(bytes("ID3\x04"))).toBe("mp3");
    expect(sniffAudio(new Uint8Array([0xff, 0xfb, 0x90]))).toBe("mp3");
    expect(sniffAudio(bytes("RIFF\0\0\0\0WAVE"))).toBe("wav");
    expect(sniffAudio(bytes("\0\0\0\x20ftypM4A "))).toBe("m4a");
    expect(sniffAudio(bytes("fLaC"))).toBe("flac");
    expect(sniffAudio(bytes("OggS"))).toBe("ogg");
    expect(sniffAudio(bytes("<html>"))).toBeNull();
  });
  test("확장자만 바꾼 파일, 크기 초과, 빈 파일, 잘못된 MIME 거부", () => {
    expect(validateAudioFile({ name: "a.mp3", size: 10, type: "audio/mpeg" }, bytes("<html>")).ok).toBe(false);
    expect(validateAudioFile({ name: "a.mp3", size: 31 * 1024 * 1024, type: "audio/mpeg" }, bytes("ID3")).ok).toBe(false);
    expect(validateAudioFile({ name: "a.mp3", size: 0, type: "audio/mpeg" }, bytes("ID3")).ok).toBe(false);
    expect(validateAudioFile({ name: "a.exe", size: 10, type: "application/x-msdownload" }, bytes("ID3")).ok).toBe(false);
    expect(validateAudioFile({ name: "a.mp3", size: 10, type: "audio/mpeg" }, bytes("ID3")).ok).toBe(true);
  });
  test("파일명 경로 조작 제거", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("..\\..\\win.ini")).toBe("win.ini");
    expect(safeFileName("....hidden.mp3")).toBe("hidden.mp3");
    expect(safeFileName("a<b>:c.mp3")).toBe("abc.mp3");
  });
});
