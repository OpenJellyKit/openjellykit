import { formatFixed, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/typing-speed-test', {
  duration: 'Time',
  seconds15: '15 s',
  seconds30: '30 s',
  minute1: '1 min',
  minutes2: '2 min',
  source: 'Text',
  passages: 'Passages',
  custom: 'My own text',
  customText: 'Your practice text',
  customPlaceholder: 'Paste or type the text you want to practise on.',
  customHelp:
    'Line breaks become spaces, and curly quotes and long dashes become the plain keys you can type.',
  targetTitle: 'Type this',
  targetLabel: 'Text to type',
  typingLabel: 'Your typing',
  typingPlaceholder: 'Start typing here. The clock starts with your first key.',
  typingHint: 'Pasting is turned off in this box. Mistakes are underlined; fix them or carry on.',
  restart: 'Restart',
  newText: 'New text',
  timeLeft: 'Time left',
  wpmSoFar: 'Words per minute',
  accuracySoFar: 'Accuracy',
  noCustomText: 'Add your own text in the box above to start.',
  ready: 'Ready when you are',
  finishedTitle: 'Result',
  netWpm: 'Words per minute',
  netWpmHint: 'Correct characters ÷ 5, per minute',
  grossWpm: 'Raw speed',
  grossWpmHint: 'Every character typed ÷ 5, per minute',
  accuracy: 'Accuracy',
  accuracyHint: 'Keys right the first time',
  mistakes: 'Mistakes made',
  time: 'Time taken',
  historyTitle: 'This session',
  historyNote: 'Results are kept only while this page is open. Nothing is saved or sent.',
  run: 'Run',
  wpmColumn: 'WPM',
  accuracyColumn: 'Accuracy',
  timeColumn: 'Time',
  dash: '–',
  wpm: (value: number) => formatNumber(value, 0),
  percent: (value: number) => `${formatFixed(value, 1)}%`,
  secondsValue: (value: number) => `${formatFixed(value, 1)} s`,
  secondsLeft: (value: number) => `${formatNumber(value, 0)} s`,
  mistakeCount: (count: number) => pluralize(count, 'mistake'),
  summary: (wpm: number, accuracy: string) =>
    `${formatNumber(wpm, 0)} words per minute at ${accuracy} accuracy.`,
  summaryNoKeys: 'The time ran out before any key was pressed.',
  passage1:
    'The library on the corner opens at nine, but the regulars arrive early. They wait on the bench by the door with flasks of tea and folded newspapers, trading opinions about the weather and the football. When the lock finally turns, everyone heads for the same chair by the window, and somehow nobody ever argues about it.',
  passage2:
    'A good bicycle repair starts with listening. Spin the wheel slowly and pay attention to every tick, rub or click. A rhythmic scrape usually means the brake pad is touching the rim, while a dull knock once per turn points to a loose spoke. Fix one noise at a time, then listen again before you reach for the next tool.',
  passage3:
    'Bread dough tells you when it is ready if you know how to ask. Press a floured finger into the top and watch the dent. If it springs back at once, give it more time. If it fills in slowly and leaves a gentle mark, it is ready for the oven. If it collapses, it has risen too far, but it will still make decent toast.',
  passage4:
    'The ferry crossing takes forty minutes on a calm day and closer to an hour when the wind turns. Most passengers stay inside with their coffee, but a few always climb to the top deck, zip their jackets to the chin and watch the island grow from a grey line into hills, houses and a harbour full of small boats.',
  passage5:
    'Moving house is mostly a lesson in how many things fit into one kitchen drawer. There are batteries of unknown charge, three keys that open nothing, a spare plug, rubber bands and a tape measure that only reaches half its length. Each item feels too useful to throw away and too odd to pack, so the whole drawer goes into a box marked misc.',
  passage6:
    'Learning to juggle takes patience more than talent. Begin with one ball and toss it from hand to hand at eye level until the arc feels boring. Add a second ball and throw it when the first one peaks. Most people drop the balls hundreds of times before the pattern clicks, and then wonder why it ever seemed difficult.',
  passage7:
    'Every spring the river near the village floods the lower meadow for a week or two. The cows move up the hill, the footpath turns into a pond and the herons arrive as if someone had sent them an invitation. When the water drops again, the grass grows thicker and greener than anywhere else in the valley.',
  passage8:
    'A short walk after lunch can change the rest of an afternoon. Leave the phone in a pocket, pick a route with a few trees, and notice small things: a cat on a wall, the smell of cut grass, a bus driver waving to a friend. Ten minutes later the problem waiting on the desk often looks smaller than it did before.',
});
