import type { ResourceBook, ResourceChapter, ResourceSubject, SectionResources } from '../api/types';
import { tEn, tHi } from '../testUtils/i18nFixture';
import {
  chapterHasVideo,
  chapterTimeline,
  chapterTopicsEyebrow,
  connectorPath,
  initialTimelineIndex,
  lastTopicKey,
  nextPlayableIndex,
  reachedEnd,
  nodeLabel,
  nodeMarker,
  currentStepIndex,
  durationMinutes,
  eyebrowText,
  formatDuration,
  isDimmed,
  journeySteps,
  lastOpenedKey,
  stepSide,
  stepTone,
  subjectIcon,
  initialExpandedSubject,
  resourceViewer,
  resourcesCacheKey,
  subjectSummary,
  textbookOpenPlan,
  topicLabel,
  visibleBooks,
  visibleChapters,
  withChapterHidden,
  withTeachingNow,
} from '../utils/resources';

const video = { mediaId: 'm1', url: 'https://cdn.example/leph1-c01/chapter/en.mp4', language: 'en', durationSec: 725, posterUrl: null };

function chapter(partial: Partial<ResourceChapter>): ResourceChapter {
  return {
    chapterId: 'leph1-c01',
    syllabusChapterId: 'sc-1',
    number: 1,
    title: 'Electric Charges and Fields',
    section: null,
    hidden: false,
    pdfUrl: 'https://ncert.nic.in/textbook/pdf/leph101.pdf',
    questionCount: 0,
    video: null,
    topics: [],
    ...partial,
  };
}

function book(partial: Partial<ResourceBook>): ResourceBook {
  return { bookCode: 'leph1', bookTitle: 'Physics Part-I', edition: 'current', chapters: [], ...partial };
}

function subject(partial: Partial<ResourceSubject>): ResourceSubject {
  return {
    subjectId: 's-phy',
    subjectName: 'Physics',
    subjectCode: 'PHY',
    teacherName: 'Meera',
    curriculumSubjectKey: 'physics',
    curriculumSubjectName: 'Physics',
    books: [],
    ...partial,
  };
}

const physics = subject({
  books: [
    book({
      chapters: [
        chapter({ video }),
        chapter({ chapterId: 'leph1-c02', syllabusChapterId: 'sc-2', number: 2, title: 'Electrostatic Potential', hidden: true }),
        chapter({
          chapterId: 'leph1-c03',
          syllabusChapterId: 'sc-3',
          number: 3,
          title: 'Current Electricity',
          topics: [{ topicId: 'leph1-c03-t01', number: '3.1', title: 'Introduction', video }],
        }),
      ],
    }),
    book({ bookCode: 'leph0', bookTitle: 'Old Physics', edition: 'legacy', chapters: [chapter({ chapterId: 'old-1', syllabusChapterId: 'old-sc' })] }),
  ],
});

describe('resourceViewer', () => {
  it('tells students, teachers and admins apart', () => {
    expect(resourceViewer({ role: 'STUDENT', ownerType: 'STUDENT' } as any)).toBe('student');
    expect(resourceViewer({ role: 'TEACHER', ownerType: 'EMPLOYEE' } as any)).toBe('teacher');
    expect(resourceViewer({ role: 'ADMIN', ownerType: 'EMPLOYEE' } as any)).toBe('admin');
  });
});

describe('visibleBooks / visibleChapters', () => {
  it('never shows a replaced (legacy) textbook', () => {
    expect(visibleBooks(physics).map((b) => b.bookCode)).toEqual(['leph1']);
  });

  it('drops a book with no chapters', () => {
    expect(visibleBooks(subject({ books: [book({})] }))).toEqual([]);
  });

  it('hides hidden chapters from students and shows them to staff', () => {
    const [current] = visibleBooks(physics);
    expect(visibleChapters(current, 'student').map((c) => c.number)).toEqual([1, 3]);
    expect(visibleChapters(current, 'teacher').map((c) => c.number)).toEqual([1, 2, 3]);
    expect(visibleChapters(current, 'admin').map((c) => c.number)).toEqual([1, 2, 3]);
  });
});

describe('chapterHasVideo / subjectSummary', () => {
  it('counts a chapter video and a topic video alike', () => {
    const [current] = visibleBooks(physics);
    expect(current.chapters.map(chapterHasVideo)).toEqual([true, false, true]);
  });

  it('summarises what the viewer will actually see', () => {
    expect(subjectSummary(physics, 'student')).toEqual({ chapters: 2, videos: 2 });
    expect(subjectSummary(physics, 'admin')).toEqual({ chapters: 3, videos: 2 });
  });

  it('opens the first subject that has chapters, else the first subject', () => {
    const unmapped = subject({ subjectId: 's-art', subjectName: 'Art', curriculumSubjectKey: null, books: [] });
    expect(initialExpandedSubject([unmapped, physics], 'student')).toBe('s-phy');
    expect(initialExpandedSubject([unmapped], 'student')).toBe('s-art');
    expect(initialExpandedSubject([], 'student')).toBeNull();
  });
});

describe('labels', () => {
  it('prefixes a topic with its printed number when there is one', () => {
    expect(topicLabel({ topicId: 't', number: '1.2', title: 'Electric Charge', video: null })).toBe('1.2  Electric Charge');
    expect(topicLabel({ topicId: 't', number: null, title: 'The Pālas', video: null })).toBe('The Pālas');
  });

  it('formats a duration as m:ss and hides an unknown one', () => {
    expect(formatDuration(725)).toBe('12:05');
    expect(formatDuration(59)).toBe('0:59');
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(0)).toBeNull();
  });

  it('keys the offline cache by school and section', () => {
    expect(resourcesCacheKey('school-1', 'sec-9')).toBe('resources:school-1:sec-9');
  });
});

describe('textbookOpenPlan', () => {
  const url = 'https://ncert.nic.in/textbook/pdf/leph101.pdf';
  it('renders in the WebView on iOS and hands off to the system on Android', () => {
    expect(textbookOpenPlan(url, 'ios')).toEqual({ kind: 'webview', url });
    expect(textbookOpenPlan(url, 'android')).toEqual({ kind: 'external', url });
  });
  it('has nothing to open without a link', () => {
    expect(textbookOpenPlan(null, 'ios')).toBeNull();
  });
});

describe('withChapterHidden', () => {
  it('flips one chapter and leaves everything else untouched', () => {
    const data: SectionResources = {
      classSectionId: 'sec-9',
      className: 'Class 12',
      section: 'A',
      grade: 12,
      generatedAt: '2026-10-18T00:00:00Z',
      subjects: [physics],
    };
    const next = withChapterHidden(data, 'sc-1', true);
    const [currentBook] = next.subjects[0].books;
    expect(currentBook.chapters.map((c) => c.hidden)).toEqual([true, true, false]);
    expect(physics.books[0].chapters[0].hidden).toBe(false);
    expect(next.subjects[0].books[1]).toBe(physics.books[1]);
  });
});

describe('withTeachingNow', () => {
  it('sets and clears one subject\'s teaching-now chapter', () => {
    const chemistry = subject({ subjectId: 'sub-chem', subjectName: 'Chemistry' });
    const data = { subjects: [physics, chemistry] };
    const marked = withTeachingNow(data, physics.subjectId, 'leph1-c03', '2026-12-11T04:00:00Z');
    expect(marked.subjects[0].teachingNowChapterId).toBe('leph1-c03');
    expect(marked.subjects[0].teachingNowSince).toBe('2026-12-11T04:00:00Z');
    expect(marked.subjects[1]).toBe(chemistry);
    const cleared = withTeachingNow(marked, physics.subjectId, null, '2026-12-11T05:00:00Z');
    expect(cleared.subjects[0].teachingNowChapterId).toBeNull();
    expect(cleared.subjects[0].teachingNowSince).toBeNull();
  });
});

describe('journey steps', () => {
  it('alternates sides starting on the left', () => {
    expect([0, 1, 2, 3].map(stepSide)).toEqual(['left', 'right', 'left', 'right']);
  });

  it('walks the books in order, skipping legacy books and, for students, hidden chapters', () => {
    const partTwo = book({ bookCode: 'leph2', bookTitle: 'Physics Part-II', chapters: [chapter({ chapterId: 'leph2-c01', syllabusChapterId: 'sc-9', number: 9, title: 'Ray Optics' })] });
    const withParts = subject({ books: [...physics.books, partTwo] });
    expect(journeySteps(withParts, 'student').map((s) => [s.index, s.side, s.chapter.chapterId])).toEqual([
      [0, 'left', 'leph1-c01'],
      [1, 'right', 'leph1-c03'],
      [2, 'left', 'leph2-c01'],
    ]);
    expect(journeySteps(withParts, 'teacher').map((s) => s.chapter.chapterId)).toEqual(['leph1-c01', 'leph1-c02', 'leph1-c03', 'leph2-c01']);
  });

  it('picks the current step: last opened, else the first with a video, else the first', () => {
    const steps = journeySteps(physics, 'admin');
    expect(currentStepIndex(steps, 'leph1-c03')).toBe(2);
    expect(currentStepIndex(steps, 'not-in-this-subject')).toBe(0);
    expect(currentStepIndex(steps, null)).toBe(0);
    const noVideo = journeySteps(subject({ books: [book({ chapters: [chapter({ chapterId: 'a' }), chapter({ chapterId: 'b', number: 2 })] })] }), 'student');
    expect(currentStepIndex(noVideo, null)).toBe(0);
    expect(currentStepIndex([], null)).toBe(-1);
  });

  it('dims the steps after the current one and hidden ones, never the ones before', () => {
    const steps = journeySteps(physics, 'admin');
    expect(steps.map((s) => stepTone(s, 2))).toEqual(['done', 'hidden', 'current']);
    expect(steps.map((s) => stepTone(s, 0))).toEqual(['current', 'hidden', 'upcoming']);
    expect(['current', 'done', 'upcoming', 'hidden'].map((tone) => isDimmed(tone as any))).toEqual([false, false, true, true]);
  });

  it('writes the eyebrow from the video length, else the topic count, else the textbook', () => {
    expect(eyebrowText(chapter({ video }), tEn)).toBe('Chapter 1 \u2022 12 min');
    expect(eyebrowText(chapter({ number: 3, topics: [{ topicId: 't', number: '3.1', title: 'Intro', video: null }] }), tEn)).toBe('Chapter 3 \u2022 1 topics');
    expect(eyebrowText(chapter({ number: 4 }), tEn)).toBe('Chapter 4 \u2022 Textbook');
    expect(eyebrowText(chapter({ video }), tHi)).toBe('\u0905\u0927\u094d\u092f\u093e\u092f 1 \u2022 12 \u092e\u093f\u0928\u091f');
    expect(durationMinutes(30)).toBe(1);
    expect(durationMinutes(null)).toBeNull();
  });

  it('keys the last-opened chapter per school, section and subject', () => {
    expect(lastOpenedKey('school-1', 'sec-9', 's-phy')).toBe('resources:last:school-1:sec-9:s-phy');
  });

  it('picks a glyph per catalogue subject and falls back to an open book', () => {
    expect(subjectIcon('mathematics')).toBe('calculator');
    expect(subjectIcon('physics')).toBe('atom');
    expect(subjectIcon('social-science')).toBe('globe');
    expect(subjectIcon('english')).toBe('book');
    expect(subjectIcon('computer-science')).toBe('laptop');
    expect(subjectIcon('accountancy')).toBe('chart-line');
    expect(subjectIcon(null)).toBe('book-open');
    expect(subjectIcon('psychology')).toBe('book-open');
  });

  it('draws the connector from under one thumbnail to the top of the next on the other side', () => {
    expect(connectorPath(300, 80, 'left', 100)).toBe('M 50 0 C 50 40, 250 40, 250 80');
    expect(connectorPath(300, 80, 'right', 100)).toBe('M 250 0 C 250 40, 50 40, 50 80');
  });
});

describe('chapter timeline', () => {
  const t1 = { topicId: 'leph1-c01-t01', number: '1.1', title: 'Introduction', video: null };
  const t2 = { topicId: 'leph1-c01-t02', number: '1.2', title: 'Electric Charge', video: { ...video, mediaId: 'm2' } };
  const t3 = { topicId: 'leph1-c01-t03', number: '1.3', title: 'Conductors and Insulators', video: { ...video, mediaId: 'm3' } };
  const withOverview = chapter({ video, topics: [t1, t2, t3] });
  const topicsOnly = chapter({ topics: [t1, t2, t3] });

  it('starts with the overview only when the chapter itself has a video, then every topic in order', () => {
    expect(chapterTimeline(withOverview, 'Chapter overview').map((n) => [n.key, n.kind, n.number])).toEqual([
      ['overview', 'overview', null],
      ['leph1-c01-t01', 'topic', '1.1'],
      ['leph1-c01-t02', 'topic', '1.2'],
      ['leph1-c01-t03', 'topic', '1.3'],
    ]);
    expect(chapterTimeline(topicsOnly, 'Chapter overview').map((n) => n.key)).toEqual(['leph1-c01-t01', 'leph1-c01-t02', 'leph1-c01-t03']);
    expect(chapterTimeline(chapter({}), 'Chapter overview')).toEqual([]);
  });

  it('opens on the remembered node when it still has a video, else the first playable one', () => {
    const nodes = chapterTimeline(withOverview, 'Chapter overview');
    expect(initialTimelineIndex(nodes, 'leph1-c01-t03')).toBe(3);
    expect(initialTimelineIndex(nodes, 'leph1-c01-t01')).toBe(0);
    expect(initialTimelineIndex(nodes, null)).toBe(0);
    expect(initialTimelineIndex(chapterTimeline(topicsOnly, 'x'), null)).toBe(1);
    expect(initialTimelineIndex(chapterTimeline(chapter({ topics: [t1] }), 'x'), 'leph1-c01-t01')).toBe(-1);
  });

  it('advances to the next node that has a video and stops at the end', () => {
    const nodes = chapterTimeline(withOverview, 'Chapter overview');
    expect(nextPlayableIndex(nodes, 0)).toBe(2);
    expect(nextPlayableIndex(nodes, 2)).toBe(3);
    expect(nextPlayableIndex(nodes, 3)).toBe(-1);
    expect(nextPlayableIndex([], 0)).toBe(-1);
  });

  it('marks the playing node filled, playable nodes outlined, the rest hollow', () => {
    expect(nodeMarker({ video }, true)).toBe('playing');
    expect(nodeMarker({ video }, false)).toBe('available');
    expect(nodeMarker({ video: null }, true)).toBe('none');
  });

  it('labels a node with its number when it has one', () => {
    expect(nodeLabel({ number: '1.2', title: 'Electric Charge' })).toBe('1.2 Electric Charge');
    expect(nodeLabel({ number: null, title: 'Chapter overview' })).toBe('Chapter overview');
  });

  it('writes the chapter eyebrow from the topic count', () => {
    expect(chapterTopicsEyebrow({ number: 1, topics: withOverview.topics }, tEn)).toBe('Chapter 1 \u2022 3 topics');
    expect(chapterTopicsEyebrow({ number: 2, topics: [] }, tEn)).toBe('Chapter 2 \u2022 Textbook');
    expect(chapterTopicsEyebrow({ number: 1, topics: withOverview.topics }, tHi)).toContain('3 ');
  });

  it('keys the remembered node per school, section and chapter', () => {
    expect(lastTopicKey('school-1', 'sec-9', 'leph1-c01')).toBe('resources:lastTopic:school-1:sec-9:leph1-c01');
  });
});

describe('reachedEnd', () => {
  it('ignores the end event the player reports before its first source has a duration', () => {
    expect(reachedEnd(0, 0)).toBe(false);
    expect(reachedEnd(NaN, 0)).toBe(false);
    expect(reachedEnd(null, null)).toBe(false);
  });

  it('accepts an end only when the playhead reached the known duration', () => {
    expect(reachedEnd(177.4, 176.9)).toBe(true);
    expect(reachedEnd(177.4, 90)).toBe(false);
  });
});
