import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import protocolVectors from "../../contracts/protocol_vectors.json";

async function jsonPost(
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<{ status: number; data: Record<string, any> }> {
  const res = await SELF.fetch(`https://gbc.example.test${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as Record<string, any> };
}

describe("Shared Protocol Contracts (Go / Cloudflare parity)", () => {
  it("matches contracts/protocol_vectors.json for checkin rewards, coupon idempotency, cross-server isolation & session isolation", async () => {
    expect(protocolVectors.schemaVersion).toBeTruthy();

    // 1. Initialize admin & login
    const setup = await jsonPost("/api/admin/setup", {
      username: "contract_admin",
      password: "StrongPassword123!",
    });
    expect(setup.status).toBe(200);

    const adminLogin = await jsonPost("/api/adminLogin", {
      username: "contract_admin",
      password: "StrongPassword123!",
    });
    expect(adminLogin.status).toBe(200);
    const adminSession = adminLogin.data.session as string;
    const adminHeaders = { [protocolVectors.sessionIsolation.adminSessionHeader]: adminSession };

    // 2. Create player & verify checkin Day-1 reward + same-day repeat rejection + formula vectors
    const createUser = await jsonPost(
      "/api",
      {
        method: "createUser",
        name: "ContractHero",
        passwd: "PlayerPassword123!",
        email: "contract@example.com",
      },
      adminHeaders,
    );
    expect(createUser.data.success).toBe(true);

    const webLogin = await jsonPost("/api/webLogin", {
      username: "ContractHero",
      password: "PlayerPassword123!",
    });
    expect(webLogin.status).toBe(200);
    const webSession = webLogin.data.session as string;
    const webHeaders = { [protocolVectors.sessionIsolation.playerSessionHeader]: webSession };

    const day1Vector = protocolVectors.checkin.streakRewardVectors.find((v) => v.streak === 1);
    expect(day1Vector).toBeDefined();

    const sign1 = await jsonPost("/api/sign", {}, webHeaders);
    expect(sign1.status).toBe(200);
    expect(sign1.data.success).toBe(true);
    expect(sign1.data.pointsAwarded).toBe(day1Vector!.expectedPoints);

    if (!protocolVectors.checkin.repeatSameDayAllowed) {
      const sign2 = await jsonPost("/api/sign", {}, webHeaders);
      expect(sign2.data.success).toBe(false);
    }

    for (const vec of protocolVectors.checkin.streakRewardVectors) {
      const effective = Math.min(Math.max(vec.streak, 1), protocolVectors.checkin.maxBonusStreakDays);
      const computed =
        protocolVectors.checkin.basePoints + effective * protocolVectors.checkin.perStreakDayBonus;
      expect(computed).toBe(vec.expectedPoints);
    }

    // 3. Session isolation: player session must never be accepted as admin session
    if (!protocolVectors.sessionIsolation.crossSessionAccepted) {
      const crossAdminRes = await jsonPost(
        "/api/admin/config",
        { action: "get" },
        { [protocolVectors.sessionIsolation.adminSessionHeader]: webSession },
      );
      expect(crossAdminRes.status).toBe(401);
    }

    // 4. Multi-server coupon redemption idempotency & cross-server isolation
    for (const serverId of ["srv-a", "srv-b"]) {
      const srvRes = await jsonPost(
        "/api/admin/servers",
        { serverId, name: serverId, enabled: true },
        adminHeaders,
      );
      expect(srvRes.status).toBe(200);
    }

    const tokA = await jsonPost(
      "/api/admin/plugin-tokens",
      { serverId: "srv-a", scope: "all" },
      adminHeaders,
    );
    const tokB = await jsonPost(
      "/api/admin/plugin-tokens",
      { serverId: "srv-b", scope: "all" },
      adminHeaders,
    );
    const secretA = tokA.data.token.secret as string;
    const secretB = tokB.data.token.secret as string;

    const genCoupon = await jsonPost(
      "/api",
      {
        method: "generateCoupon",
        type: "bundle",
        items: [{ itemId: "minecraft:diamond", amount: 1 }],
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        designatedPlayer: "ContractHero",
        oneTimeUse: true,
        serverId: "srv-a",
      },
      adminHeaders,
    );
    expect(genCoupon.data.success).toBe(true);
    const couponCode = (genCoupon.data.couponCode ?? genCoupon.data.code) as string;
    expect(couponCode).toBeTruthy();

    const reqIdHeader = protocolVectors.pluginProtocol.requestIdHeader;
    const verHeader = protocolVectors.pluginProtocol.versionHeader;
    const redeemUrl = `https://gbc.example.test/plugin-api${protocolVectors.pluginProtocol.endpoints.find((e) => e === "/api")}`;

    // 4a. Cross-server redemption must be rejected
    const crossSrvRes = await SELF.fetch(redeemUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretB}`,
        "Content-Type": "application/json",
        [reqIdHeader]: "cf-req-cross-1",
        [verHeader]: "1.1.0",
      },
      body: JSON.stringify({
        method: "useCoupon",
        username: "ContractHero",
        code: couponCode,
        requestId: "cf-req-cross-1",
      }),
    });
    const crossSrvData = (await crossSrvRes.json()) as { success: boolean };
    expect(crossSrvData.success).toBe(protocolVectors.couponRedemption.idempotency.crossServerId.expectSuccess);

    // 4b. First redemption on srv-a succeeds
    const firstRes = await SELF.fetch(redeemUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretA}`,
        "Content-Type": "application/json",
        [reqIdHeader]: "cf-req-idem-1",
        [verHeader]: "1.1.0",
      },
      body: JSON.stringify({
        method: "useCoupon",
        username: "ContractHero",
        code: couponCode,
        requestId: "cf-req-idem-1",
      }),
    });
    expect(firstRes.status).toBe(200);
    expect(((await firstRes.json()) as { success: boolean }).success).toBe(true);

    // 4c. Same requestId + same payload replays with expectedStatus (200)
    const replayRes = await SELF.fetch(redeemUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretA}`,
        "Content-Type": "application/json",
        [reqIdHeader]: "cf-req-idem-1",
        [verHeader]: "1.1.0",
      },
      body: JSON.stringify({
        method: "useCoupon",
        username: "ContractHero",
        code: couponCode,
        requestId: "cf-req-idem-1",
      }),
    });
    expect(replayRes.status).toBe(
      protocolVectors.couponRedemption.idempotency.sameRequestIdSamePayload.expectedStatus,
    );
    expect(((await replayRes.json()) as { success: boolean }).success).toBe(true);

    // 4d. Same requestId + different payload returns 409 request_id_conflict
    const conflictRes = await SELF.fetch(redeemUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretA}`,
        "Content-Type": "application/json",
        [reqIdHeader]: "cf-req-idem-1",
        [verHeader]: "1.1.0",
      },
      body: JSON.stringify({
        method: "useCoupon",
        username: "OtherPlayer",
        code: couponCode,
        requestId: "cf-req-idem-1",
      }),
    });
    expect(conflictRes.status).toBe(
      protocolVectors.couponRedemption.idempotency.sameRequestIdDifferentPayload.expectedStatus,
    );
    const conflictBody = (await conflictRes.json()) as { success: boolean; message?: string };
    expect(conflictBody.success).toBe(false);

    // 4e. One-time-use coupon second redemption with new requestId must fail
    const secondUseRes = await SELF.fetch(redeemUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretA}`,
        "Content-Type": "application/json",
        [reqIdHeader]: "cf-req-idem-2",
        [verHeader]: "1.1.0",
      },
      body: JSON.stringify({
        method: "useCoupon",
        username: "ContractHero",
        code: couponCode,
        requestId: "cf-req-idem-2",
      }),
    });
    const secondUseBody = (await secondUseRes.json()) as { success: boolean };
    expect(secondUseBody.success).toBe(
      protocolVectors.couponRedemption.idempotency.oneTimeUseNewRequestId.expectSuccess,
    );
  });
});
