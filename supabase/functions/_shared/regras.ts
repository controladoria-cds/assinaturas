// Regras puras (sem I/O). Testadas em tests/regras.test.ts.
export const OTP_INTERVALO_S = 60;
export const OTP_MAX_24H = 10;
export const OTP_MAX_TENTATIVAS = 5;
export const OTP_VALIDADE_MIN = 10;

type Data = string | Date;
const ms = (d: Data) => new Date(d).getTime();

export type OtpLinha = { codigo_hash: string; expira_em: Data; tentativas: number; usado: boolean };

/** `emitidos`: OTPs já gerados para o signatário (qualquer ordem). */
export function podeEmitirOtp(emitidos: { criado_em: Data }[], agora: Date = new Date()):
  { ok: true } | { ok: false; motivo: "intervalo" | "limite_24h"; espera_s?: number } {
  const t = emitidos.map((o) => ms(o.criado_em));
  const ultimo = Math.max(0, ...t);
  const espera = Math.ceil((ultimo + OTP_INTERVALO_S * 1000 - agora.getTime()) / 1000);
  if (t.length && espera > 0) return { ok: false, motivo: "intervalo", espera_s: espera };
  if (t.filter((x) => agora.getTime() - x < 24 * 3600e3).length >= OTP_MAX_24H) return { ok: false, motivo: "limite_24h" };
  return { ok: true };
}

/** Estado do OTP ANTES da tentativa atual (a Edge incrementa `tentativas` de forma atômica depois). */
export function validarOtp(otp: OtpLinha | null, hashInformado: string, agora: Date = new Date()):
  "ok" | "inexistente" | "usado" | "expirado" | "bloqueado" | "errado" {
  if (!otp) return "inexistente";
  if (otp.usado) return "usado";
  if (ms(otp.expira_em) <= agora.getTime()) return "expirado";
  if (otp.tentativas >= OTP_MAX_TENTATIVAS) return "bloqueado";
  return iguais(otp.codigo_hash, hashInformado) ? "ok" : "errado";
}

type Sig = { id: string; ordem: number; estado: string };
/** Ids que podem assinar agora. Recusa encerra tudo; sequencial libera só o menor `ordem` pendente (empate = mesmo grupo). */
export function proximoLiberado(ordem: "sequencial" | "paralela", sigs: Sig[]): string[] {
  if (sigs.some((s) => s.estado === "recusado")) return [];
  const pend = sigs.filter((s) => s.estado !== "assinado");
  if (ordem === "paralela") return pend.map((s) => s.id);
  const min = Math.min(...pend.map((s) => s.ordem));
  return pend.filter((s) => s.ordem === min).map((s) => s.id);
}

export async function sha256hex(d: string | Uint8Array): Promise<string> {
  const b = typeof d === "string" ? new TextEncoder().encode(d) : d;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const hashOtp = (codigo: string, signatarioId: string) => sha256hex(`${signatarioId}:${codigo}`);

/** Comparação em tempo constante para hashes hex. */
export function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function cpfValido(cpf: string): boolean {
  const n = (cpf ?? "").replace(/\D/g, "");
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false;
  const dv = (k: number) => {
    let s = 0;
    for (let i = 0; i < k; i++) s += Number(n[i]) * (k + 1 - i);
    return ((s * 10) % 11) % 10;
  };
  return dv(9) === Number(n[9]) && dv(10) === Number(n[10]);
}

const partesBRT = (d: Data) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(d)).map((p) => [p.type, p.value]),
  );

export const fmtBRT = (d: Data) => {
  const p = partesBRT(d);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
};

/** `prazo` = 'YYYY-MM-DD' (vale até o fim desse dia em Brasília). */
export function prazoVencido(prazo: string | null, agora: Date = new Date()): boolean {
  if (!prazo) return false;
  const p = partesBRT(agora);
  return prazo < `${p.year}-${p.month}-${p.day}`;
}

/** Token do link: derivado (HMAC) para reemitir convite/lembrete sem guardar o token; o banco guarda só o SHA-256. */
export async function tokenSignatario(segredo: string, signatarioId: string, documentoId: string, email: string): Promise<string> { // o e-mail entra no token: corrigir o e-mail invalida o link antigo
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const m = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${documentoId}:${signatarioId}:${String(email).trim().toLowerCase()}`)));
  return btoa(String.fromCharCode(...m)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export const mascararEmail = (e: string) => e.replace(/^(.).*(@.*)$/, "$1***$2");
export const mascararCpf = (c: string | null) => {
  const n = (c ?? "").replace(/\D/g, "");
  return n.length === 11 ? `***.${n.slice(3, 6)}.${n.slice(6, 9)}-**` : null;
};

/** Senha temporária legível (sem 0/O/1/l/I), 14 caracteres, ~80 bits. */
export function senhaTemporaria(): string {
  const A = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const lim = 256 - (256 % A.length); // sem viés de módulo
  let s = "";
  while (s.length < 14) for (const b of crypto.getRandomValues(new Uint8Array(20))) if (b < lim && s.length < 14) s += A[b % A.length];
  return s;
}

type Acesso = { id: string; staff: boolean; admin: boolean };
/** Valida troca de acesso. `todos` = acessos atuais; admin ativo = staff e admin. Devolve o código do erro ou null. */
export function validarAlteracao(eu: string, id: string, novo: { staff: boolean; admin: boolean }, todos: Acesso[]): "proprio_admin" | "ultimo_admin" | null {
  const segue = novo.admin && novo.staff;
  if (id === eu && !segue) return "proprio_admin";
  const era = todos.find((u) => u.id === id);
  const ativos = todos.filter((u) => u.admin && u.staff).length;
  if (era?.admin && era.staff && !segue && ativos <= 1) return "ultimo_admin";
  return null;
}

/** Exclusão num projeto compartilhado: só apaga o login se ele não é do controle e não deixa histórico nosso. */
export function decidirExclusao(
  eu: string, id: string, info: { usaControle: boolean; temHistorico: boolean }, todos: Acesso[],
): { erro: "proprio_admin" | "ultimo_admin" } | { modo: "apagado" | "acesso_removido"; motivo?: "usa_controle" | "tem_historico" } {
  const erro = validarAlteracao(eu, id, { staff: false, admin: false }, todos);
  if (erro) return { erro };
  if (info.usaControle) return { modo: "acesso_removido", motivo: "usa_controle" };
  if (info.temHistorico) return { modo: "acesso_removido", motivo: "tem_historico" };
  return { modo: "apagado" };
}
