/* Swap out: before its first set, an exercise in a workout can be swapped for
 * another, which takes its place and targets; the plan is left alone. */

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const plain = (value) => JSON.parse(JSON.stringify(value));
const call = (app, method, path, body) =>
  app.run(`api(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, body: ${JSON.stringify(body ?? {})} })`).then(plain);

async function workout() {
  const app = loadApp();
  const data = await app.run("localData()");
  const [a, b, c, d] = plain(data.exercises).map((e) => e.id);
  const plan = await call(app, "POST", "/plans", {
    name: "Day A",
    items: [
      { exercise_id: a, target_sets: 3, target_reps: 5, target_rpe: 7, rest_seconds: 180 },
      { exercise_id: b, target_sets: 3, target_reps: 10, target_rpe: 8, rest_seconds: 90 },
    ],
  });
  const session = await call(app, "POST", "/sessions", { plan_id: plan.id });
  return { app, plan, session, a, b, c, d };
}

test("swap keeps the place and targets, and leaves the plan alone", async () => {
  const { app, plan, session, a, b, c } = await workout();
  const after = await call(app, "PUT", `/sessions/${session.id}/items/${a}`, { exercise_id: c });
  assert.deepEqual(after.items.map((it) => it.exercise_id), [c, b]);
  const first = after.items[0];
  assert.deepEqual(
    [first.target_sets, first.target_reps, first.target_rpe, first.rest_seconds],
    [3, 5, 7, 180],
  );
  const plans = plain((await app.run("localData()")).plans);
  assert.equal(plans.find((p) => p.id === plan.id).items[0].exercise_id, a);
});

test("swap is refused once a set is logged, or for one already in the workout", async () => {
  const { app, session, a, b, c } = await workout();
  await assert.rejects(call(app, "PUT", `/sessions/${session.id}/items/${a}`, { exercise_id: b }), /already in this workout/);
  await call(app, "POST", `/sessions/${session.id}/sets`, { exercise_id: a, weight: 100, reps: 5, rpe: null, warmup: true });
  await assert.rejects(call(app, "PUT", `/sessions/${session.id}/items/${a}`, { exercise_id: c }), /already logged/);
});

test("swap takes changed targets when given", async () => {
  const { app, session, a, b, c } = await workout();
  const after = await call(app, "PUT", `/sessions/${session.id}/items/${a}`, {
    exercise_id: c, target_sets: 4, target_reps: 8, target_rpe: null, rest_seconds: 120,
  });
  const first = after.items[0];
  assert.deepEqual(
    [first.exercise_id, first.target_sets, first.target_reps, first.target_rpe, first.rest_seconds],
    [c, 4, 8, null, 120],
  );
  assert.equal(after.items[1].exercise_id, b);
});

test("edit changes sets, reps and RPE in place and keeps rest", async () => {
  const { app, session, a, b } = await workout();
  const after = await call(app, "PUT", `/sessions/${session.id}/items/${a}`, {
    exercise_id: a, target_sets: 5, target_reps: 3, target_rpe: 8.5,
  });
  const first = after.items[0];
  assert.deepEqual(
    [first.exercise_id, first.target_sets, first.target_reps, first.target_rpe, first.rest_seconds],
    [a, 5, 3, 8.5, 180],
  );
  assert.equal(after.items[1].exercise_id, b);
});
