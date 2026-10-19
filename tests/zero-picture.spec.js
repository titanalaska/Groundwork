// The zero picture (Matt, 10/18-19/26).
//
// "Highlight where I'm supposed to measure from ... I have a description of where it says
// to do it from, but it's not always understandable as what it is." Then, between new posts
// to measure from and a picture: "a small picture of the location of the measuring spot."
// 19 of WSRCC's 30 zeros are off their bed's own picture -- a corner post 100+ ft away --
// so the picture is a window of the SITE MAP, where every zero is. The distances are not
// touched: the zero is the one the rows were measured from.
//
// Pinned here: the ring lands on the zero worked out on paper from the plan, the tape line
// runs the way the rows say on every bed, every bed with Tape it out gets one, and a tap
// opens the whole map with the same mark on it.

const { test, expect } = require('@playwright/test');
const { loadApp, openJob } = require('./helpers');

async function bedView(page, job) {
  await loadApp(page);
  await openJob(page, job);
  await page.evaluate(() => { view = 'zones'; renderAll(); });
}

const ring = (page, sel) => page.evaluate((s) => {
  const c = document.querySelector(s + ' circle.zero-ring');
  return { x: +c.getAttribute('cx'), y: +c.getAttribute('cy') };
}, sel);

for (const [job, beds] of [['h2s', 39], ['wsrcc', 30], ['baxter', 9]]) {
  test(`every ${job} bed with Tape it out has a zero picture`, async ({ page }) => {
    // On paper, the beds in each job's stakes data: Home2 39, WSRCC 30, Baxter 9.
    await bedView(page, job);
    const n = await page.evaluate(() => ({
      staked: Object.keys(BED_STAKES.beds).length,
      pics: document.querySelectorAll('.zero-pic svg circle.zero-ring').length,
    }));
    expect(n.staked).toBe(beds);
    expect(n.pics).toBe(beds);
  });
}

test('the ring sits on the zero worked out on paper from each plan', async ({ page }) => {
  // In site-map pixels, the frame the picture and the dots share (MAP_PLAN).
  //
  // WSRCC bed 7, "NW fence corner post", (665.0, 808.0) pt on page 1. The map is the plan
  // from (540, 530) at 4013 / 2100 = 1.91095 px/pt:
  //   y = (808.0 - 530) x 1.91095 = 531.24.   x = (665.0 - 540) x 1.91095 = 238.87, and the
  //   ring sits where the post meets the FITTED west fence line, a fraction of a point off it.
  await bedView(page, 'wsrcc');
  let r = await ring(page, '#bed-B07 .zero-pic');
  expect(Math.abs(r.y - 531.24)).toBeLessThan(0.5);
  expect(Math.abs(r.x - 238.87)).toBeLessThan(2);

  // Baxter bed 3, the east end of the Area A island curb, south side: (540.0, 219.39) pt on
  // the bid set (BAXTER-built.json). Map from (95, 95) at 4013 / 620 = 6.47258 px/pt:
  //   x = 445 x 6.47258 = 2880.30;  y = 124.39 x 6.47258 = 805.12.
  await openJob(page, 'baxter');
  await page.evaluate(() => renderAll());
  r = await ring(page, '#bed-B03 .zero-pic');
  expect(Math.abs(r.x - 2880.30)).toBeLessThan(0.5);
  expect(Math.abs(r.y - 805.12)).toBeLessThan(0.5);

  // Home2 bed 1, the east end of the curb that runs west to (752.46, 534.36): (1410.90,
  // 539.16) pt on the vector L102. Scan px = pt / 0.48; the map is the scan from (94, 517):
  //   x = 1410.90 / 0.48 - 94 = 2845.38;  y = 539.16 / 0.48 - 517 = 606.25.
  await openJob(page, 'h2s');
  await page.evaluate(() => renderAll());
  r = await ring(page, '#bed-B01 .zero-pic');
  expect(Math.abs(r.x - 2845.38)).toBeLessThan(0.5);
  expect(Math.abs(r.y - 606.25)).toBeLessThan(0.5);
});

test('the tape line runs the way the rows say, on every bed of every job', async ({ page }) => {
  // The rows' "going west" came from the stakes scripts; the drawn line from the zero data.
  // On a north-up map west is LEFT, south is DOWN. Every direction a bed's rows use must
  // have a drawn end of the tape that way from the ring -- a flipped or swapped line fails.
  // A row under 6 in along is square off the zero itself, with no tape to draw: Home2 B02's
  // first Pine is 0' 0" "going north", the sign of a -0.00 ft rounding.
  await loadApp(page);
  const wrong = [];
  for (const job of ['h2s', 'wsrcc', 'baxter']) {
    await openJob(page, job);
    wrong.push(...await page.evaluate((j) => {
      view = 'zones'; renderAll();
      const out = [];
      Object.keys(BED_STAKES.beds).forEach((bed) => {
        const pic = document.querySelector('#bed-' + bed + ' .zero-pic svg');
        if (!pic) { out.push(j + ' ' + bed + ': no picture'); return; }
        const c = pic.querySelector('circle.zero-ring');
        const l = pic.querySelector('line.zero-tape');
        const z = [+c.getAttribute('cx'), +c.getAttribute('cy')];
        const ends = [[+l.getAttribute('x1'), +l.getAttribute('y1')], [+l.getAttribute('x2'), +l.getAttribute('y2')]];
        const way = { east: (d) => d[0] > Math.abs(d[1]), west: (d) => -d[0] > Math.abs(d[1]),
                      south: (d) => d[1] > Math.abs(d[0]), north: (d) => -d[1] > Math.abs(d[0]) };
        new Set(BED_STAKES.beds[bed].rows.filter((r) => r.along >= 0.5).map((r) => r.dir)).forEach((dir) => {
          const ok = ends.some((e) => way[dir]([e[0] - z[0], e[1] - z[1]]));
          if (!ok) out.push(j + ' ' + bed + ': nothing drawn going ' + dir);
        });
      });
      return out;
    }, job));
  }
  expect(wrong).toEqual([]);
});

test('a tap opens the whole site map with the same mark on it', async ({ page }) => {
  await bedView(page, 'wsrcc');
  const small = await ring(page, '#bed-B31 .zero-pic');
  await page.click('#bed-B31 .zero-pic');
  await expect(page.locator('#lightbox')).toBeVisible();
  expect(await page.locator('#lbImg').getAttribute('src')).toBe('./beds-wsrcc/v3/site-map.jpg');
  const big = await ring(page, '#lbDots');
  expect(big).toEqual(small);
  // Back closes it; the next map opened from the site map itself carries no zero mark.
  await page.evaluate(() => showLightbox(null, ''));
  await page.evaluate(() => openPicture(BED_IMG + 'site-map.jpg', 'Site map'));
  expect(await page.locator('#lbDots circle.zero-ring').count()).toBe(0);
});

test('the zero picture says what it is in Spanish', async ({ page }) => {
  await bedView(page, 'h2s');
  await expect(page.locator('#bed-B01 .zero-cap')).toHaveText('Where the tape starts. Tap for the whole site map.');
  await page.evaluate(() => setLang('es'));
  await expect(page.locator('#bed-B01 .zero-cap')).toHaveText('Dónde empieza la cinta. Toca para ver todo el mapa del sitio.');
});
