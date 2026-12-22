import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScript } from "./support/load-typescript.mjs";

function authFixture(path, fetch) {
  const window = Object.assign(new EventTarget(), { location: new URL(path, "https://blog.test") });
  const { registerUserAuth } = loadTypeScript("src/alpine/userAuth.ts", { window, fetch });
  let auth;
  registerUserAuth({
    data(name, create) {
      assert.equal(name, "userAuth");
      auth = create();
    },
  });
  return { auth, window };
}

test("使用 Halo 用户中心接口读取当前用户和角色", async () => {
  let endpoint;
  const { auth } = authFixture("/", async (url) => {
    endpoint = url;
    return {
      ok: true,
      json: async () => ({
        user: { metadata: { name: "editor" }, spec: { displayName: "编辑" } },
        roles: [{ metadata: { annotations: { "rbac.authorization.halo.run/display-name": "协作者" } } }],
      }),
    };
  });
  await auth.checkLoginStatus();
  assert.equal(endpoint, "/apis/uc.api.halo.run/v1alpha1/users/-");
  assert.equal(auth.currentUser.name, "编辑");
  assert.equal(auth.currentUser.roleDisplayName, "协作者");
  assert.equal(auth.ready, true);
});

test("登录和登出保留来源参数，切换到认证页后回跳到首页", async () => {
  const { auth, window } = authFixture("/?sort=update", async () => ({ ok: false }));
  auth.init();
  await new Promise(setImmediate);
  assert.equal(auth.currentUser, null);
  assert.equal(auth.ready, true);
  assert.equal(auth.loginUrl, "/login?redirect_uri=%2F%3Fsort%3Dupdate");
  for (const path of ["/login", "/logout", "/signup", "/password-reset", "/complete-profile", "/challenges/otp"]) {
    window.location = new URL(path, "https://blog.test");
    window.dispatchEvent(new Event("swup:success"));
    assert.equal(auth.loginUrl, "/login?redirect_uri=%2F");
    assert.equal(auth.logoutUrl, "/logout?redirect_uri=%2F");
  }
});
