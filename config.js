// Preencha com os dados do SEU projeto Supabase:
// Supabase > Project Settings > API (ou "Data API")
//
// - SUPABASE_URL:      o "Project URL"
// - SUPABASE_ANON_KEY: a chave "anon" / "public"
//
// A chave anon pode ficar no navegador: quem protege os dados são as permissões
// (RLS) criadas pelo schema_financeiro_v2.sql.
// NUNCA coloque aqui a chave "service_role": ela ignora todas as permissões.

window.APP_CONFIG = {
  SUPABASE_URL: 'https://rzsznoartmlezeumxztp.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_mIo8bjLrPuDa1huqqmdVbg_ScpOAzRo',
  EMPRESA_ID: 2,            // 2 = Story's (1 = Zen, para o caixa da Zen depois)
  EMPRESA_NOME: "Story's",

  // Comissão da atendente nas vendas de UniTv: o admin muda na pasta Vendas UniTv (fica no banco, tabela
  // comissao_unitv, com data de início). Estes valores só valem se o banco não tiver nenhum.
  // Só conta venda dentro das faixas Mensal (unitário acima de 10 até 90)
  // e Anual (acima de 119 até 480).
  COMISSAO_UNITV: {
    VALOR_POR_CODIGO: 1.00,           // R$ por código vendido
    VALOR_UNITARIO_ESPECIAL: 30.00,   // quando o valor unitário for exatamente este...
    VALOR_POR_CODIGO_ESPECIAL: 2.00   // ...paga este valor por código
  }
};
