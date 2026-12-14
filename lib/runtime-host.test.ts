import { describe, expect, it } from "vitest";
import { isLoopbackHost, isPrivateHost, resolveBrowserHost } from "./runtime-host";

describe("runtime-host", () => {
  it("detecta loopback y rangos privados", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("172.31.70.149")).toBe(false);
    expect(isPrivateHost("10.0.0.5")).toBe(true);
    expect(isPrivateHost("192.168.1.20")).toBe(true);
    expect(isPrivateHost("172.16.0.1")).toBe(true);
    expect(isPrivateHost("172.31.255.1")).toBe(true);
    expect(isPrivateHost("172.32.0.1")).toBe(false);
    expect(isPrivateHost("8.8.8.8")).toBe(false);
  });

  it("usa el host de la página cuando la API está configurada como localhost", () => {
    expect(resolveBrowserHost("localhost", "172.31.70.149")).toBe("172.31.70.149");
    expect(resolveBrowserHost("127.0.0.1", "192.168.0.10")).toBe("192.168.0.10");
    // En localhost se respeta la configuración.
    expect(resolveBrowserHost("localhost", "localhost")).toBe("localhost");
  });

  it("corrige una IP privada antigua sin tocar dominios públicos", () => {
    expect(resolveBrowserHost("10.175.161.68", "172.31.70.149")).toBe("172.31.70.149");
    // En localhost se ignora una IP privada heredada.
    expect(resolveBrowserHost("10.175.161.68", "localhost")).toBe("localhost");
    expect(resolveBrowserHost("api.ejemplo.com", "172.31.70.149")).toBe("api.ejemplo.com");
  });

  it("cae al host de la página si no hay configuración", () => {
    expect(resolveBrowserHost(undefined, "172.31.70.149")).toBe("172.31.70.149");
    expect(resolveBrowserHost(null, "172.31.70.149")).toBe("172.31.70.149");
  });
});
