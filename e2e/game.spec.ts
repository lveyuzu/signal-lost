import { expect, test } from "@playwright/test";
import { createRoom, currentRound, isJammer, joinRoom, newPlayer, type Player } from "./helpers";

test("four players play a whole game, jammer and vote included", async ({ browser }) => {
  const players: Player[] = [];
  for (const name of ["Ada", "Bob", "Cy", "Di"]) players.push(await newPlayer(browser, name));
  const [host, ...guests] = players as [Player, ...Player[]];

  const code = await createRoom(host);
  for (const g of guests) await joinRoom(g, code);
  for (const p of players) await expect(p.page.locator(".players li")).toHaveCount(4);

  // Only the host can start.
  for (const g of guests) await expect(g.page.getByRole("button", { name: "Start game" })).toHaveCount(0);
  await host.page.getByRole("button", { name: "Start game" }).click();

  // Exactly one player is told they are the jammer.
  await expect(host.page.locator(".round-head")).toBeVisible();
  const jammers: Player[] = [];
  for (const p of players) if (await isJammer(p)) jammers.push(p);
  expect(jammers).toHaveLength(1);
  const jammer = jammers[0]!;

  for (let round = 1; round <= 4; round++) {
    const { transmitter, word } = await currentRound(players, round);
    const guessers = players.filter((p) => p !== transmitter);

    // The word never reaches a guesser's page.
    for (const g of guessers) await expect(g.page.locator("body")).not.toContainText(new RegExp(`\\b${word}\\b`, "i"));

    // The transmitter sends an emoji and a number.
    const tx = transmitter.page;
    await tx.locator(".emoji-grid button").first().click();
    await tx.getByRole("button", { name: /Send signal/ }).click();
    await tx.getByRole("tab", { name: "Number" }).click();
    await tx.locator(".number-input").fill("42");
    await tx.getByRole("button", { name: /Send signal/ }).click();
    await expect(tx.getByRole("button", { name: /Send signal \(3 left\)/ })).toBeVisible();

    // The jammer slips in a fake signal whenever it's someone else's round.
    if (jammer !== transmitter) {
      const jp = jammer.page;
      await jp.getByText("⚡ Jam this round").click();
      await jp.locator(".jam-panel .emoji-grid button").nth(5).click();
      await jp.getByRole("button", { name: "Send fake signal" }).click();
      await expect(jp.locator(".jammed-note")).toBeVisible();

      // Everyone sees three signals; only the transmitter sees which one is fake.
      for (const p of players) await expect(p.page.locator(".signal-feed .signal:not(.empty)")).toHaveCount(3);
      await expect(tx.locator(".signal-feed .jammed")).toHaveCount(1);
      for (const g of guessers) await expect(g.page.locator(".signal-feed .jammed")).toHaveCount(0);
    }

    // A wrong guess, then everyone solves it, which ends the round early.
    const first = guessers[0]!.page;
    await first.getByPlaceholder("Your guess").fill("definitely not it");
    await first.getByRole("button", { name: "Guess" }).click();
    await expect(first.getByText("Nope, try again.")).toBeVisible();
    for (const g of guessers) {
      await g.page.waitForTimeout(450); // the server ignores guesses sent too fast
      await g.page.getByPlaceholder("Your guess").fill(word.toUpperCase());
      await g.page.getByRole("button", { name: "Guess" }).click();
    }
    for (const p of players) await expect(p.page.locator(".secret.reveal .word")).toHaveText(word);
    if (jammer !== transmitter)
      for (const p of players) await expect(p.page.locator(".signal-feed .jammed")).toHaveCount(1);
  }

  // The vote: everyone picks the jammer, and the jammer picks someone else to blend in.
  for (const p of players) await expect(p.page.getByText("Who was jamming the line?")).toBeVisible();
  for (const p of players) {
    const target = p === jammer ? players.find((q) => q !== jammer)! : jammer;
    await p.page.locator(".vote-list button", { hasText: target.name }).click();
  }

  for (const p of players) {
    await expect(p.page.locator(".outcome")).toContainText("the jammer");
    await expect(p.page.locator(".outcome")).toContainText("got caught");
    await expect(p.page.locator(".results li")).toHaveCount(4);
  }
  await expect(host.page.locator(".results li", { hasText: jammer.name })).toContainText("3 votes");

  // Back to the lobby resets scores for the next game.
  await host.page.getByRole("button", { name: "Back to lobby" }).click();
  for (const p of players) await expect(p.page.getByRole("heading", { name: /Players/ })).toBeVisible();
});

test("a player who refreshes keeps their seat", async ({ browser }) => {
  const host = await newPlayer(browser, "Ada");
  const guest = await newPlayer(browser, "Bob");
  const code = await createRoom(host);
  await joinRoom(guest, code);

  await guest.page.reload();
  await expect(guest.page.locator(".room-code .code")).toHaveText(code);
  await expect(host.page.locator(".players li")).toHaveCount(2);
  await expect(host.page.locator(".players li", { hasText: "Bob" })).not.toHaveClass(/away/);
});

test("joining a room that doesn't exist explains what went wrong", async ({ browser }) => {
  const p = await newPlayer(browser, "Ada");
  await p.page.goto("/?room=ZZZZ");
  await p.page.getByLabel("Your name").fill("Ada");
  await p.page.getByRole("button", { name: "Join" }).click();
  await expect(p.page.locator(".notice")).toHaveText("No room with that code.");
});

test("the host leaving passes host to the next player", async ({ browser }) => {
  const host = await newPlayer(browser, "Ada");
  const guest = await newPlayer(browser, "Bob");
  const code = await createRoom(host);
  await joinRoom(guest, code);

  await host.page.getByRole("button", { name: "Leave room" }).click();
  await expect(guest.page.locator(".players li")).toHaveCount(1);
  await expect(guest.page.locator(".players li", { hasText: "Bob" })).toContainText("host");
});
