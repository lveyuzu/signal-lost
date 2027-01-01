import { expect, type Browser, type Page } from "@playwright/test";

export interface Player {
  name: string;
  page: Page;
}

/** Each player gets their own browser context, like separate devices. */
export async function newPlayer(browser: Browser, name: string): Promise<Player> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", (err) => {
    throw new Error(`[${name}] uncaught error in the page: ${err.message}`);
  });
  return { name, page };
}

export async function createRoom(host: Player): Promise<string> {
  await host.page.goto("/");
  await host.page.getByLabel("Your name").fill(host.name);
  await host.page.getByRole("button", { name: "Create a new room" }).click();
  const code = host.page.locator(".room-code .code");
  await expect(code).toHaveText(/^[A-Z]{4}$/);
  return (await code.textContent())!;
}

export async function joinRoom(player: Player, code: string): Promise<void> {
  // Arriving by invite link pre-fills the code.
  await player.page.goto(`/?room=${code}`);
  await expect(player.page.getByLabel("Room code")).toHaveValue(code);
  await player.page.getByLabel("Your name").fill(player.name);
  await player.page.getByRole("button", { name: "Join" }).click();
  await expect(player.page.locator(".players")).toContainText(player.name);
}

export async function isTransmitter(p: Player): Promise<boolean> {
  return (await p.page.locator(".secret .label", { hasText: "Your word" }).count()) > 0;
}

export async function isJammer(p: Player): Promise<boolean> {
  return (await p.page.locator(".jammer-banner").count()) > 0;
}

/** Wait until every player is in a new round and return who transmits it. */
export async function currentRound(players: Player[], n: number) {
  for (const p of players) await expect(p.page.locator(".round-head")).toContainText(`Round ${n} of`);
  let transmitter: Player | undefined;
  for (const p of players) if (await isTransmitter(p)) transmitter = p;
  expect(transmitter, `round ${n} has a transmitter`).toBeDefined();
  const word = (await transmitter!.page.locator(".secret .word").textContent())!.trim();
  return { transmitter: transmitter!, word };
}
