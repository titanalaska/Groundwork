// The compass on the plan pictures (Matt, 10/18/26: "groundwork needs the
// same compass on the maps", after Bootprint got one).
//
// Groundwork's maps are pictures cut from each job's plan sheet, and they
// never turn -- so the arrow is fixed per job, pointing wherever THAT sheet's
// north is. A plan is not always drawn north-up, which is why each job
// carries its own figure and a job with none shows no arrow at all: a guessed
// "north is up" is the exact confusion this is here to end.
//
// Each sheet's north, read off the plan itself (degrees clockwise from the
// top of the picture to true north):
//   h2s     0  L102 is drawn north-up; the parcel is square to north within
//              0.1 deg, and the georeference fitted with no rotation.
//   wsrcc   0  The raven north arrow points straight up on both planting
//              sheets of "WSRCC Landscape Plans.pdf" (read 10/18/26).
//   baxter  0  Sheet L1 north-up, true-north arrow checked (the bed-view
//              design spec, 10/7/26); the Enhanced plan was registered to it
//              by a pure shift, so the v3 pictures keep that frame.

const { test, expect } = require('@playwright/test');
const { loadApp, openJob } = require('./helpers');

async function bedView(page, job) {
  await loadApp(page);
  await openJob(page, job);
  await page.evaluate(() => { view = 'zones'; renderAll(); });
}

// Where an arrow's tip points on screen, as a unit vector: x to the right,
// y DOWN, so straight up is (0, -1). Read off the transform the browser
// applies, so it holds whatever CSS produced it.
const arrowDirection = (page, selector) => page.evaluate((sel) => {
  const svg = document.querySelector(sel + ' svg');
  const t = getComputedStyle(svg).transform;
  const m = t === 'none' ? new DOMMatrix() : new DOMMatrix(t);
  const a = m.transformPoint(new DOMPoint(0, 0));
  const b = m.transformPoint(new DOMPoint(0, -1));
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}, selector);

async function expectArrow(page, selector, x, y) {
  const d = await arrowDirection(page, selector);
  expect(Math.abs(d.x - x) < 0.01 && Math.abs(d.y - y) < 0.01,
    `arrow points (${d.x.toFixed(3)}, ${d.y.toFixed(3)}), wanted (${x}, ${y})`).toBe(true);
}

test('each job\'s north is on record as read off its own plan', async ({ page }) => {
  await loadApp(page);
  const north = await page.evaluate(() => ({
    h2s: JOB_DATA.h2s.north, wsrcc: JOB_DATA.wsrcc.north, baxter: JOB_DATA.baxter.north,
  }));
  // The figures at the top of this file, with where each came from.
  expect(north).toEqual({ h2s: 0, wsrcc: 0, baxter: 0 });
});

for (const job of ['h2s', 'wsrcc', 'baxter']) {
  test(`the ${job} site map carries an N arrow pointing up`, async ({ page }) => {
    await bedView(page, job);
    await expect(page.locator('.map-title .north-badge')).toBeVisible();
    await expectArrow(page, '.map-title .north-badge', 0, -1);
  });
}

test('the arrow never covers a bed number on any site map', async ({ page }) => {
  // It sits in the map's title bar for this reason: in the plan's top-right
  // corner it covered WSRCC's bed 4 on a 320 px phone, the narrowest, where
  // a fixed-size badge covers the most plan.
  await page.setViewportSize({ width: 320, height: 800 });
  await loadApp(page);
  for (const job of ['h2s', 'wsrcc', 'baxter']) {
    await openJob(page, job);
    await page.evaluate(() => { view = 'zones'; renderAll(); });
    // The map picture loads lazily, and until it does the stack is 0 px tall
    // and every dot sits on one line -- so nothing is measured until it has
    // its real size. (The first version of this test passed with the arrow
    // parked mid-map for exactly that reason.)
    await page.locator('.map-stack img').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const img = document.querySelector('.map-stack img');
      return img && img.complete && img.naturalWidth > 0 &&
        document.querySelector('.map-stack').getBoundingClientRect().height > 100;
    });
    const under = await page.evaluate(() => {
      const badge = document.querySelector('.map-title .north-badge').getBoundingClientRect();
      return [...document.querySelectorAll('.map-stack .map-dots circle')].filter((c) => {
        const q = c.getBoundingClientRect();
        return q.right > badge.left && q.left < badge.right && q.bottom > badge.top && q.top < badge.bottom;
      }).map((c) => c.nextSibling.textContent);
    });
    expect(under, `${job}: bed numbers under the arrow`).toEqual([]);
  }
});

test('every bed picture carries the arrow too', async ({ page }) => {
  // A bed card's picture is a crop of the same sheet, and it is where "Tape
  // it out" says "north of the curb".
  await bedView(page, 'h2s');
  const n = await page.evaluate(() => ({
    pics: document.querySelectorAll('.bed-pic:not(.bed-run)').length,
    badges: document.querySelectorAll('.bed-pic:not(.bed-run) .north-badge').length,
  }));
  expect(n.pics).toBe(44); // Home2: 44 beds, one picture each
  expect(n.badges).toBe(n.pics);
  await expectArrow(page, '#bed-B01 .bed-pic .north-badge', 0, -1);
});

test('a sheet drawn turned turns the arrow with it', async ({ page }) => {
  // No plan in the app is turned today, so this is the case the per-job
  // figure exists for. North 90 degrees clockwise of the top: the arrow
  // points right, (1, 0). North 225: down and to the left,
  // (sin 225, -cos 225) = (-0.707, 0.707).
  await bedView(page, 'h2s');
  await page.evaluate(() => { JOB_DATA.h2s.north = 90; renderAll(); });
  await expect(page.locator('.map-title .north-badge')).toBeVisible();
  await expectArrow(page, '.map-title .north-badge', 1, 0);
  await page.evaluate(() => { JOB_DATA.h2s.north = 225; renderAll(); });
  await expectArrow(page, '.map-title .north-badge', -Math.SQRT1_2, Math.SQRT1_2);
});

test('a job whose north is not on record shows no arrow, never a guessed one', async ({ page }) => {
  await bedView(page, 'h2s');
  await page.evaluate(() => { delete JOB_DATA.h2s.north; renderAll(); });
  expect(await page.locator('.north-badge').count()).toBe(0);
});

test('the full-size view keeps the arrow in its top bar, for the map and a bed, not a plant symbol', async ({ page }) => {
  // In the top bar, not on the picture: the picture pinch-zooms and scrolls,
  // and an arrow riding on it would scroll out of sight.
  await bedView(page, 'wsrcc');
  await page.evaluate(() => showLightbox(BED_IMG + 'site-map.jpg', 'Site map'));
  await expect(page.locator('#lightbox .lb-bar .north-badge')).toBeVisible();
  await expectArrow(page, '#lightbox .lb-bar .north-badge', 0, -1);

  await page.evaluate(() => showLightbox(BED_IMG + 'B03.jpg', 'Bed 3'));
  await expect(page.locator('#lightbox .lb-bar .north-badge')).toBeVisible();

  // A plant symbol has no north.
  await page.evaluate(() => showLightbox(SYM_IMG + 'CA.png', 'Ivory Halo'));
  expect(await page.locator('#lightbox .north-badge').count()).toBe(0);
});

test('the arrow says North in English and Norte in Spanish', async ({ page }) => {
  await bedView(page, 'h2s');
  await expect(page.locator('.map-title .north-badge')).toHaveAttribute('aria-label', 'North');
  await page.evaluate(() => setLang('es'));
  await expect(page.locator('.map-title .north-badge')).toHaveAttribute('aria-label', 'Norte');
  await expect(page.locator('.map-title .north-badge')).toHaveAttribute('title', 'Norte');
});
