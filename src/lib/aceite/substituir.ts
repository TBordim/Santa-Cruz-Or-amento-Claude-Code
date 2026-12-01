import { prisma } from "@/lib/db";

// Pedido revisado: o Aceite anterior (mesmo cliente, mesmo Nº do ERP) é encerrado como "substituído", sem gerar a
// pendência de cancelar OF e pedido no ERP nem o aviso à Pré-impressão, porque o Nº e a OF continuam valendo. O Nº e o
// número da OF passam para o Aceite novo e os Pedidos de Material ativos também (Compras confere a quantidade, que pode
// ter mudado com o item acrescentado). Pedido do Thiago e da Karen em 01/12/2026. Só monta as operações; quem chama as grava.
export function substituirAceite(p: {
  outro: { id: string; etapa: string; numeroOF: string | null; pedidosMaterial: { id: string; status: string }[] };
  novoId: string;
  novoOrcamento: string | null;
  numero: string;
  nome: string;
  agora: Date;
}) {
  const { outro, novoId, novoOrcamento, numero, nome, agora } = p;
  const ativos = outro.pedidosMaterial.filter((x) => x.status !== "CANCELADO");
  const ref = novoOrcamento ? `do orçamento ${novoOrcamento}` : "do orçamento revisado";
  const operacoes = [
    prisma.aceite.update({
      where: { id: outro.id },
      data: {
        numero: null,
        etapa: "CANCELADO",
        canceladoEm: agora,
        canceladoPor: nome,
        canceladoMotivo: `Substituído pelo Aceite ${ref} (mesmo pedido, revisado): o Nº ${numero}${outro.numeroOF ? ` e a OF ${outro.numeroOF}` : ""} passaram para ele.`,
        canceladoNaEtapa: outro.etapa,
        canceladoErpPendente: false,
        canceladoAvisarPreImpressao: false,
      },
    }),
    prisma.negociacaoData.updateMany({
      where: { aceiteId: outro.id, status: { not: "ENCERRADA" } },
      data: { status: "ENCERRADA", encerradaEm: agora, encerradaPor: nome, encerradaObs: "Pedido substituído pelo Aceite revisado." },
    }),
    prisma.pedidoMaterial.updateMany({ where: { aceiteId: outro.id, status: { not: "CANCELADO" } }, data: { aceiteId: novoId, loteId: null } }),
    ...(ativos.length
      ? [
          prisma.pedidoMaterialEvento.createMany({
            data: ativos.map((x) => ({
              pedidoId: x.id,
              tipo: "ACEITE_SUBSTITUIDO",
              texto: `Pedido passado para o Aceite revisado ${ref} (cliente acrescentou item). Compras: confira se a quantidade ainda serve.`,
              porNome: nome,
            })),
          }),
        ]
      : []),
  ];
  return { operacoes, numeroOF: outro.numeroOF };
}
