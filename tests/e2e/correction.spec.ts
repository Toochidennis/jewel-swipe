import { test, expect, open, read, idle, drag, seedPlayerProfile } from './helpers';
interface RecordedAnimation {
  duration: ReturnType<AnimationEffect['getTiming']>['duration'];
  frames: ComputedKeyframe[];
}

test('gold level reveal stays non-blocking and refills the emblem progress', async ({
  page,
  isMobile,
}) => {
  await open(page);
  const initial = (await read(page)).state;
  await seedPlayerProfile(page, 9);
  await page.evaluate((state) => localStorage.setItem('prismline.save.v1', JSON.stringify(state)), {
    ...initial,
    rowsClearedTotal: 9,
    score: 72,
  });
  await page.reload();
  await idle(page);
  // Observe at creation: the brief beam can finish before a slow browser poll.
  await page.evaluate(() => {
    const effects: Record<string, RecordedAnimation[]> = {};
    Reflect.set(window, '__correctionEffects', effects);
    new MutationObserver(() => {
      for (const selector of ['#level-beam', '.level-emblem', '#level-refill', '#reward']) {
        const animations = document.querySelector(selector)?.getAnimations() ?? [];
        if (animations.length)
          effects[selector] = animations.map((a) => ({
            duration: a.effect?.getTiming().duration,
            frames: (a.effect as KeyframeEffect).getKeyframes(),
          }));
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await idle(page);
  await expect(page.locator('#level-banner')).toHaveText('LEVEL 2');
  await expect(page.locator('#level-progress')).toHaveJSProperty('value', 0);
  const effects = await page.evaluate(() => {
    const recorded = Reflect.get(window, '__correctionEffects') as Record<
      string,
      RecordedAnimation[]
    >;
    const frames = (selector: string) => recorded[selector];
    return {
      beam: frames('#level-beam'),
      emblem: frames('.level-emblem'),
      refill: frames('#level-refill'),
    };
  });
  expect(effects.beam?.[0]?.duration).toBe(400);
  expect(effects.emblem?.length).toBeGreaterThan(0);
  expect(effects.refill?.length).toBeGreaterThan(0);
  expect((await read(page)).busy).toBe(false);
  const reward = await page.locator('#reward').evaluate((node) => ({
    color: getComputedStyle(node).color,
    frames: (Reflect.get(window, '__correctionEffects') as Record<string, RecordedAnimation[]>)[
      '#reward'
    ]?.[0]?.frames,
  }));
  expect(reward.color).toBe('rgb(255, 255, 255)');
  expect(reward.frames?.some((frame) => String(frame.transform).includes('scale(1.1)'))).toBe(true);
});
