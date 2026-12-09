// Cross-species words (the owner, 4 Dec 2026): the hub's own words come from the species row, an owner's dated row wins,
// and with no row a neutral word shows. Invented rows only.
const { test, expect } = require('../support/test');
const { openView } = require('../support/tabs');

async function signedIn(page) {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof spW === 'function' && typeof LOAD !== 'undefined' && LOAD.state === 'ok');
}

test('Species words come from the species row, an owner dated row wins, and no row gives neutral words @regression', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const out = {}, keepS = T['BLD-species.csv'], keepR = T['BLD-breeding_rule.csv'], keepD = CD.dogs;
    out.noRow = spMany();   // no species table: the records' own word
    T['BLD-species.csv'] = [{ id: 'sp-dog', code: 'dog', common_name: 'Dog', young_word: 'puppy', group_of_young_word: 'litter', adult_female_word: 'bitch', adult_male_word: 'stud' }];
    out.many = spMany(); out.female = spW('adult_female_word', 'female'); out.nav = HubNav.VIEWS.dogs.label;
    T['BLD-species.csv'] = [{ id: 'sp-zz', code: 'zz', common_name: 'Cat', young_word: 'kitten', group_of_young_word: 'litter', adult_female_word: 'queen', adult_male_word: 'tom' },
      { id: 'sp-zy', code: 'zy', common_name: 'Horse', young_word: 'foal', group_of_young_word: '', adult_female_word: 'mare' }];
    CD.dogs = [{ species: 'zz' }, { species: 'zz' }, { species: 'zy' }];
    out.catMany = spMany(); out.catFemale = spW('adult_female_word', 'female'); out.horseYoung = spW('young_word', 'young', 'zy');
    out.horseGroup = spW('group_of_young_word', 'birth group', 'zy');
    T['BLD-breeding_rule.csv'] = (keepR || []).concat([{ rule_key: 'species.sp-zz.young_word', value: 'kit', effective_from: '2020-01-01' },
      { rule_key: 'species.sp-zz.young_word', value: 'later', effective_from: '2099-01-01' }]);
    out.owner = spW('young_word', 'young');
    T['BLD-species.csv'] = []; CD.dogs = [];
    out.none = [spMany(), spW('adult_female_word', 'female'), spT('Most {g}s per {f}')];
    T['BLD-species.csv'] = keepS; T['BLD-breeding_rule.csv'] = keepR; CD.dogs = keepD;
    return out;
  });
  expect(got).toEqual({ noRow: 'Dogs', many: 'Dogs', female: 'bitch', nav: 'Dogs', catMany: 'Cats', catFemale: 'queen', horseYoung: 'foal',
    horseGroup: 'birth group', owner: 'kit', none: ['Animals', 'female', 'Most birth groups per female'] });
});

test('Compliance names its breeding rules in the species words @live', async ({ page }) => {
  await signedIn(page);
  await openView(page, 'compliance');
  const w = await page.evaluate(() => ({ f: spW('adult_female_word', 'female'), g: spW('group_of_young_word', 'birth group'), b: capFirst(spW('birth_event_word', 'birth')) }));
  const opts = page.locator('#brKey option');
  await expect(opts.filter({ hasText: 'Youngest age a ' + w.f + ' can be mated' })).toHaveCount(1);   // live: bitch
  await expect(opts.filter({ hasText: 'Most ' + w.g + 's per ' + w.f + ' (' + w.g + 's)' })).toHaveCount(1);
  await expect(opts.filter({ hasText: w.b + ' window opens' })).toHaveCount(1);
  await expect(opts.filter({ hasText: '{' })).toHaveCount(0);
});

test('Compliance rules and checks: the topic and check names are species words, nothing says Breeding, and no rule-count nag shows @live', async ({ page }) => {
  await signedIn(page);
  await openView(page, 'compliance');
  const w = await page.evaluate(() => ({ g: spW('group_of_young_word', 'birth group'), b: capFirst(spW('birth_event_word', 'birth')) }));
  await expect(page.locator('#compliance, #main').first()).toContainText('Data checks, your rules and room limits.');
  await expect(page.locator('#compProblems')).not.toContainText('rules not set');
  await expect(page.locator('#checksCard')).not.toContainText('Breeding rules');
  const grp = page.locator('#compRules [data-rule-group="breeding"] h4');
  if (await grp.count()) await expect(grp).toContainText(w.b + ' and ' + w.g + 's');   // live: shown once a breeding rule is set
  const names = await page.evaluate(() => [CHECKNAME['litter gap'], CHECKNAME['litter count'], RULE_GROUPS[0][1]].map(spT));
  expect(names).toEqual(['Time between ' + w.g + 's', 'Most ' + w.g + 's', w.b + ' and ' + w.g + 's']);
  await expect(page.locator('#compRules h4', { hasText: /^Breeding/ })).toHaveCount(0);
});

test('Rooms and the round count animals in the species words: 1 cat, 2 cats, and Areas names the site word @live', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const keepS = T['BLD-species.csv'], keepD = CD.dogs;
    T['BLD-species.csv'] = [{ id: 'sp-zz', code: 'cat', common_name: 'Cat' }];
    CD.dogs = [{ species: 'cat' }];
    const out = [dogWord(1), dogWord(2)];
    T['BLD-species.csv'] = keepS; CD.dogs = keepD;
    return out.concat([dogWord(2) === spMany().toLowerCase()]);
  });
  expect(got).toEqual(['cat', 'cats', true]);
});

test('Jobs ask for the animal in the species word: a cat site says Tick a cat, and with no species the records give the word @live', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const keepS = T['BLD-species.csv'], keepD = CD.dogs;
    const v = { types: [{ id: 'cty-zz', type_key: 'zz', label: 'Pretend job', target: 'none', site_scope: 'per_dog', effective_from: '2020-01-01' }], today: todayISO() };
    T['BLD-species.csv'] = [{ id: 'sp-zz', code: 'cat', common_name: 'Cat', young_word: 'kitten' }];
    CD.dogs = [{ species: 'cat' }];
    const cat = BLDJobsView.savePlans(v, 'zz', [], {}, '').error;
    T['BLD-species.csv'] = []; CD.dogs = [];
    const none = BLDJobsView.savePlans(v, 'zz', [], {}, '').error;
    T['BLD-species.csv'] = keepS; CD.dogs = keepD;
    return [cat, none];
  });
  expect(got).toEqual(['Tick a cat.', 'Tick an animal.']);
});

test('Litters take the species group word with a right plural: litters for a dog row, clutches for a parrot row @live', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const keepS = T['BLD-species.csv'], keepD = CD.dogs, out = [];
    CD.dogs = [{ species: 'zz' }];
    T['BLD-species.csv'] = [{ id: 'sp-zz', code: 'zz', common_name: 'Dog', group_of_young_word: 'litter' }]; out.push(spGs());
    T['BLD-species.csv'] = [{ id: 'sp-zz', code: 'zz', common_name: 'Parrot', group_of_young_word: 'clutch' }]; out.push(spGs());
    T['BLD-species.csv'] = keepS; CD.dogs = keepD;
    return out;
  });
  expect(got).toEqual(['litters', 'clutches']);
  const label = await page.evaluate(() => HubNav.VIEWS.litters.label);
  await page.evaluate(() => go('litters', false));
  await expect(page.locator('#main h2').first()).toHaveText(label);   // live: Litters
});

test('Main and Today use the species words: the here tile and the list button @live', async ({ page }) => {
  await signedIn(page);
  const many = await page.evaluate(() => spMany());
  await page.evaluate(() => go('today', false));
  await expect(page.locator('#main')).toContainText(many.toLowerCase() + ' here');
  await expect(page.locator('#main')).not.toContainText(/Show the dogs/i);
});

test('Staff page names the animals in the species words: the staff phone Where link lists them by room @live', async ({ page }) => {
  await signedIn(page);
  const many = await page.evaluate(() => spMany());
  await page.evaluate(() => go('staff', false));
  await expect(page.locator('#main')).toContainText(many + ' by room');
});
