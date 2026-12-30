// modules/apps-config.js
// Os outros apps da casa. Todos vivem no mesmo endereço, em pastas vizinhas.
// config: chaves públicas do Firebase de cada um (as mesmas do próprio app; a
// proteção vem do login e das regras).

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
  gradus: {
    name: "Gradus", href: "../Gradus/", about: "Próximo treino e a semana",
    config: {
      apiKey: "AIzaSyDtZ-TFkxgwdWA_HiJGgKL504Op2HUdLhM",
      authDomain: "gradus-f7359.firebaseapp.com",
      projectId: "gradus-f7359",
      storageBucket: "gradus-f7359.firebasestorage.app",
      messagingSenderId: "348247339199",
      appId: "1:348247339199:web:c9a663b1f6261ab3de960a",
    },
  },
  monitor: {
    name: "Monitor", href: "../Monitor/", about: "Alertas e próximos eventos dos investimentos", values: true,
    config: {
      apiKey: "AIzaSyBr0nLx1-TG7Vte3Q8fUSxpl63Wcnu3hDw",
      authDomain: "monitor-investimentos-d7505.firebaseapp.com",
      projectId: "monitor-investimentos-d7505",
      storageBucket: "monitor-investimentos-d7505.firebasestorage.app",
      messagingSenderId: "582021503335",
      appId: "1:582021503335:web:37f52d5d872efdaff7f7c2",
    },
  },
};
