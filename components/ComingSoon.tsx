import type { Dict } from "@/lib/i18n";
import SeaSound from "./SeaSound";
import Shore from "./Shore";
import s from "./ComingSoon.module.css";

/*
 * Abertura "Em breve": o que o público vê no muitobala.com enquanto o site não é lançado.
 * Só a frase e as cores (degradê rosa para bege), sem nome, logo, faixa ou e-mail (pedido do Nani).
 * Por cima, o mesmo mar do cabeçalho do site cobrindo a tela: a onda vai e vem passando por cima da frase,
 * com som de mar sintetizado no mesmo ritmo (liga no primeiro toque; botão discreto no canto).
 */
export default function ComingSoon({ t }: { t: Dict }) {
  const c = t.comingSoon;
  return (
    <main className={s.soon}>
      <h1 className={s.title}>
        <span>{c.kicker}</span>
        <span>{c.line}</span>
      </h1>
      <Shore variant="screen" />
      <SeaSound on={c.soundOn} off={c.soundOff} />
    </main>
  );
}
