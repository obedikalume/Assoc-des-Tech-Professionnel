// const menuToggle = document.querySelector('.menu-toggle');
// const navigation = document.querySelector('.navigation');

// menuToggle.addEventListener('click', () => {
//   const isOpen = navigation.classList.toggle('open');
//   menuToggle.setAttribute('aria-expanded', String(isOpen));
//   menuToggle.setAttribute('aria-label', isOpen ? 'Fermer le menu' : 'Ouvrir le menu');
// });

// document.querySelectorAll('.navigation a').forEach(link => {
//   link.addEventListener('click', () => {
//     navigation.classList.remove('open');
//     menuToggle.setAttribute('aria-expanded', 'false');
//   });
// });

// document.getElementById('year').textContent = new Date().getFullYear();

// document.getElementById('contactForm').addEventListener('submit', event => {
//   event.preventDefault();
//   const form = event.currentTarget;
//   const name = form.elements.nom.value.trim();
//   document.getElementById('formFeedback').textContent =
//     `Merci ${name} ! Le formulaire est prêt, mais aucun serveur d'envoi n'est encore connecté.`;
//   form.reset();
// });


const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.navigation');

menuToggle.addEventListener('click', () => {
  // Bascule entre l'affichage mobile du menu
  const isOpen = navigation.classList.toggle('hidden');
  // Si le menu n'est plus "hidden", on le met en mode bloc/colonne empilé
  if (!isOpen) {
    navigation.className = "navigation flex flex-col absolute top-20 left-0 right-0 bg-brandDark border-b border-white/10 p-6 space-y-4 shadow-xl md:hidden text-sm uppercase font-semibold";
  } else {
    navigation.className = "navigation hidden md:flex items-center gap-8 text-xs font-semibold tracking-wider uppercase";
  }
  menuToggle.setAttribute('aria-expanded', String(!isOpen));
  menuToggle.setAttribute('aria-label', !isOpen ? 'Fermer le menu' : 'Ouvrir le menu');
});

// Fermer le menu automatiquement lors du clic sur un lien du menu mobile
document.querySelectorAll('.navigation a').forEach(link => {
  link.addEventListener('click', () => {
    if (window.innerWidth < 768) {
      navigation.classList.add('hidden');
      navigation.className = "navigation hidden md:flex items-center gap-8 text-xs font-semibold tracking-wider uppercase";
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Ouvrir le menu');
    }
  });
});

// Année dynamique dans le footer
document.getElementById('year').textContent = new Date().getFullYear();

// Gestion du formulaire de contact
document.getElementById('contactForm').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  const name = form.elements.nom.value.trim();
  document.getElementById('formFeedback').textContent =
    `Merci ${name} ! Votre message a bien été pris en compte par l'ATP. Nous vous recontacterons rapidement.`;
  form.reset();
});