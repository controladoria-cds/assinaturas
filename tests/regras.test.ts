// Roda com `deno test tests/` ou `node --test tests/` (node:test funciona nos dois).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cpfValido, fmtBRT, hashOtp, podeEmitirOtp, prazoVencido, proximoLiberado, sha256hex, tokenSignatario, validarOtp,
} from "../supabase/functions/_shared/regras.ts";

const agora = new Date("2026-12-02T15:00:00Z");
const antes = (s: number) => new Date(agora.getTime() - s * 1000);

test("OTP: 60 s entre codigos", () => {
  assert.deepEqual(podeEmitirOtp([], agora), { ok: true });
  const r = podeEmitirOtp([{ criado_em: antes(59) }], agora);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.motivo, "intervalo");
  assert.equal(!r.ok && r.espera_s, 1);
  assert.deepEqual(podeEmitirOtp([{ criado_em: antes(60) }], agora), { ok: true });
});

test("OTP: maximo 10 por 24 h", () => {
  const dez = Array.from({ length: 10 }, (_, i) => ({ criado_em: antes(120 + i * 3600) }));
  const r = podeEmitirOtp(dez, agora);
  assert.equal(!r.ok && r.motivo, "limite_24h");
  const nove = dez.slice(0, 9);
  assert.deepEqual(podeEmitirOtp(nove, agora), { ok: true });
  // o mais antigo saiu da janela de 24 h
  const fora = [...nove, { criado_em: antes(24 * 3600 + 1) }];
  assert.deepEqual(podeEmitirOtp(fora, agora), { ok: true });
});

test("OTP: validade de 10 min, 5 tentativas, uso unico", async () => {
  const hash = await hashOtp("123456", "sig-1");
  const base = { codigo_hash: hash, expira_em: new Date(agora.getTime() + 600e3), tentativas: 0, usado: false };
  assert.equal(validarOtp(base, hash, agora), "ok");
  assert.equal(validarOtp(base, await hashOtp("000000", "sig-1"), agora), "errado");
  assert.equal(validarOtp(base, await hashOtp("123456", "sig-2"), agora), "errado"); // atrelado ao signatario
  assert.equal(validarOtp(null, hash, agora), "inexistente");
  assert.equal(validarOtp({ ...base, usado: true }, hash, agora), "usado");
  assert.equal(validarOtp({ ...base, expira_em: agora }, hash, agora), "expirado");
  assert.equal(validarOtp({ ...base, expira_em: new Date(agora.getTime() - 1) }, hash, agora), "expirado");
  assert.equal(validarOtp({ ...base, tentativas: 4 }, hash, agora), "ok"); // 5a tentativa ainda vale
  assert.equal(validarOtp({ ...base, tentativas: 5 }, hash, agora), "bloqueado"); // certo ou nao
});

const sig = (id: string, ordem: number, estado = "aguardando") => ({ id, ordem, estado });

test("ordem sequencial: so o proximo pendente", () => {
  const l = [sig("a", 1), sig("b", 2), sig("c", 3)];
  assert.deepEqual(proximoLiberado("sequencial", l), ["a"]);
  l[0].estado = "assinado";
  assert.deepEqual(proximoLiberado("sequencial", l), ["b"]);
  l[1].estado = "assinado";
  assert.deepEqual(proximoLiberado("sequencial", l), ["c"]);
  l[2].estado = "assinado";
  assert.deepEqual(proximoLiberado("sequencial", l), []);
});

test("ordem sequencial: empate libera o grupo; paralela libera todos; recusa encerra", () => {
  assert.deepEqual(proximoLiberado("sequencial", [sig("a", 1), sig("b", 1), sig("c", 2)]), ["a", "b"]);
  assert.deepEqual(proximoLiberado("paralela", [sig("a", 1), sig("b", 2, "assinado"), sig("c", 3)]), ["a", "c"]);
  assert.deepEqual(proximoLiberado("sequencial", [sig("a", 1, "recusado"), sig("b", 2)]), []);
});

test("sha256hex: vetores conhecidos", async () => {
  assert.equal(await sha256hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(await sha256hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(await sha256hex(new TextEncoder().encode("abc")), await sha256hex("abc"));
});

test("cpfValido", () => {
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("52998224725"), true);
  assert.equal(cpfValido("529.982.247-24"), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(cpfValido("123"), false);
  assert.equal(cpfValido(""), false);
});

test("prazo vale ate o fim do dia em Brasilia", () => {
  assert.equal(prazoVencido(null, agora), false);
  assert.equal(prazoVencido("2026-12-02", agora), false);
  assert.equal(prazoVencido("2026-12-01", agora), true);
  // 02:30 UTC de 3/12 ainda e 2/12 em Brasilia (UTC-3)
  assert.equal(prazoVencido("2026-12-02", new Date("2026-12-03T02:30:00Z")), false);
  assert.equal(prazoVencido("2026-12-02", new Date("2026-12-03T03:00:00Z")), true);
});

test("fmtBRT e token derivado", async () => {
  assert.equal(fmtBRT("2026-12-02T15:04:05Z"), "02/12/2026 12:04:05");
  const t1 = await tokenSignatario("segredo", "s1", "d1");
  assert.equal(t1, await tokenSignatario("segredo", "s1", "d1"));
  assert.notEqual(t1, await tokenSignatario("segredo", "s2", "d1"));
  assert.notEqual(t1, await tokenSignatario("outro", "s1", "d1"));
  assert.match(t1, /^[A-Za-z0-9_-]{43}$/);
});

test("senhaTemporaria: 14 caracteres legiveis e diferentes", async () => {
  const { senhaTemporaria } = await import("../supabase/functions/_shared/regras.ts");
  const a = senhaTemporaria(), b = senhaTemporaria();
  assert.match(a, /^[abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789]{14}$/);
  assert.notEqual(a, b);
});

test("validarAlteracao: nao tira o proprio admin nem o ultimo", async () => {
  const { validarAlteracao } = await import("../supabase/functions/_shared/regras.ts");
  const u = (id: string, staff: boolean, admin: boolean) => ({ id, staff, admin });
  const um = [u("a", true, true), u("b", true, false)];
  assert.equal(validarAlteracao("a", "a", { staff: true, admin: false }, um), "proprio_admin");
  assert.equal(validarAlteracao("a", "a", { staff: false, admin: true }, um), "proprio_admin");
  assert.equal(validarAlteracao("a", "a", { staff: true, admin: true }, um), null);
  assert.equal(validarAlteracao("x", "a", { staff: true, admin: false }, um), "ultimo_admin"); // outro admin tentando; so ha 1
  const dois = [u("a", true, true), u("c", true, true)];
  assert.equal(validarAlteracao("a", "c", { staff: true, admin: false }, dois), null);
  assert.equal(validarAlteracao("a", "b", { staff: true, admin: true }, um), null); // promover
  assert.equal(validarAlteracao("a", "b", { staff: false, admin: false }, um), null); // tirar staff de comum
});

test("decidirExclusao: apaga so login sem controle e sem historico", async () => {
  const { decidirExclusao } = await import("../supabase/functions/_shared/regras.ts");
  const u = (id: string, staff: boolean, admin: boolean) => ({ id, staff, admin });
  const todos = [u("a", true, true), u("b", true, false), u("c", true, true)];
  const livre = { usaControle: false, temHistorico: false };
  assert.deepEqual(decidirExclusao("a", "b", livre, todos), { modo: "apagado" });
  assert.deepEqual(decidirExclusao("a", "b", { usaControle: true, temHistorico: true }, todos), { modo: "acesso_removido", motivo: "usa_controle" });
  assert.deepEqual(decidirExclusao("a", "b", { usaControle: false, temHistorico: true }, todos), { modo: "acesso_removido", motivo: "tem_historico" });
  assert.deepEqual(decidirExclusao("a", "a", livre, todos), { erro: "proprio_admin" });
  assert.deepEqual(decidirExclusao("a", "c", livre, todos), { modo: "apagado" }); // ha outro admin
  assert.deepEqual(decidirExclusao("x", "a", livre, [u("a", true, true), u("b", true, false)]), { erro: "ultimo_admin" });
});
