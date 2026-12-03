// Cliente service role, CORS, erros e fila de e-mail. Segredos so via Deno.env (nunca no Git).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.1";
import { sha256hex, tokenSignatario } from "./regras.ts";

export type Db = SupabaseClient;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export class Erro extends Error {
  constructor(public status: number, public codigo: string, mensagem?: string, public extra: Record<string, unknown> = {}) {
    super(mensagem ?? codigo);
  }
}

export const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export const cfg = (nome: string): string => {
  const v = Deno.env.get(nome);
  if (!v) throw new Erro(500, "config", `Segredo ${nome} nao configurado`);
  return v;
};

export const criarDb = (): Db =>
  createClient(cfg("SUPABASE_URL"), cfg("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false }, db: { schema: "termos" } }); // projeto compartilhado: tudo nosso vive em `termos`

/** Resultado do supabase-js -> dado, ou 500. */
export function ler<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Erro(500, "db", r.error.message);
  return r.data;
}

// shortcut: cf-connecting-ip (definido pela borda) ou ULTIMO salto do x-forwarded-for; o primeiro e forjavel pelo cliente.
// Nao confirmado em producao que a borda do Supabase anexa o IP real no fim; conferir num pedido real.
export const ipDe = (req: Request) =>
  req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",").pop()?.trim() || null;

/** Todo endpoint: POST JSON {acao, ...}; Erro vira {erro, mensagem} com o status certo. */
export function servir(h: (req: Request, corpo: Record<string, any>, db: Db) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      if (req.method !== "POST") throw new Erro(405, "metodo");
      const corpo = await req.json().catch(() => null);
      if (!corpo || typeof corpo !== "object") throw new Erro(400, "json_invalido");
      return json(await h(req, corpo, criarDb()));
    } catch (e) {
      if (e instanceof Erro) return json({ erro: e.codigo, mensagem: e.message, ...e.extra }, e.status);
      console.error(e);
      return json({ erro: "interno", mensagem: "Erro interno." }, 500);
    }
  });
}

export async function baixar(db: Db, path: string): Promise<Uint8Array> {
  const { data, error } = await db.storage.from("termos").download(path);
  if (error || !data) throw new Erro(422, "arquivo_ausente", `Arquivo nao encontrado: ${path}`);
  return new Uint8Array(await data.arrayBuffer());
}

type Email = { dono: string; para: string; assunto: string; corpo: string; anexo_path?: string | null };

/** Sempre fila_email: o agente Outlook local do dono do documento envia. */
export async function enviarEmail(db: Db, e: Email): Promise<void> {
  ler(await db.from("fila_email").insert({ dono: e.dono, para: e.para, assunto: e.assunto, corpo: e.corpo, anexo_path: e.anexo_path ?? null }));
}

export const linkSite = (caminho: string) => `${cfg("SITE_URL").replace(/\/$/, "")}/#/${caminho}`;

/** Convite/lembrete com o link derivado do token. Devolve o link. */
export async function enviarConvite(db: Db, d: { id: string; dono: string; titulo: string; prazo: string | null }, s: { id: string; nome: string; email: string }, lembrete = false) {
  const token = await tokenSignatario(cfg("TOKEN_SECRET"), s.id, d.id, s.email);
  ler(await db.from("signatarios").update({ token_hash: await sha256hex(token) }).eq("id", s.id)); // garante que o link enviado vale
  const link = linkSite(`assinar/${token}`);
  const prazo = d.prazo ? `\nPrazo: ${d.prazo.split("-").reverse().join("/")}` : "";
  await enviarEmail(db, {
    dono: d.dono,
    para: s.email,
    assunto: `${lembrete ? "Lembrete: " : ""}Assinatura solicitada: ${d.titulo}`,
    corpo: `Ola, ${s.nome}.\n\nO documento "${d.titulo}" aguarda a sua assinatura eletronica.\nAcesse: ${link}${prazo}\n\nO acesso e pessoal; nao encaminhe este e-mail.`,
  });
  return link;
}
