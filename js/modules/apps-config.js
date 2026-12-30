// modules/apps-config.js
// Os outros apps da casa. Todos vivem no mesmo endereço, em pastas vizinhas.
// config: chaves públicas do Firebase de cada um (as mesmas do próprio app; a
// proteção vem do login e das regras). Sem config: só atalho.

export const APPS = {
  capital: {
    name: "Capital", href: "../Capital/", about: "Contas a vencer e fatura do cartão", values: true,
    config: {
      apiKey: "AIzaSyBWay1YVEZGGEpiIqfbg2z-hPKatN-FRwo",
      authDomain: "financa-pessoal-5609d.firebaseapp.com",
      projectId: "financa-pessoal-5609d",
      storageBucket: "financa-pessoal-5609d.firebasestorage.app",
      messagingSenderId: "489113149318",
      appId: "1:489113149318:web:619cf12bf35f56d253d607",
    },
  },
  garagem: {
    name: "Garagem", href: "../Meu-carro/", about: "Manutenção vencida ou próxima",
    config: {
      apiKey: "AIzaSyAWFFOZ_MV-mOiPJlCYPrr_-r6u70-1rrY",
      authDomain: "garagem-fox.firebaseapp.com",
      projectId: "garagem-fox",
      storageBucket: "garagem-fox.firebasestorage.app",
      messagingSenderId: "461191340907",
      appId: "1:461191340907:web:cdd83522e183cbb9e3a22e",
    },
  },
  gradus: { name: "Gradus", href: "../Gradus/", about: "Treinos" },
  monitor: { name: "Monitor", href: "../Monitor/", about: "Investimentos" },
};
