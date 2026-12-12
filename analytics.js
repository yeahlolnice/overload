// Google Tag Manager, loaded from this file so the CSP needs no inline script.
// Loads the shared yeahlolnice.com container so the roll-up GA4 property sees this site too.
// To give Overload its own container, add its GTM id before the shared one.
(function () {
  var ids = ['GTM-W5SZSFFV'];
  var dataLayer = (window.dataLayer = window.dataLayer || []);
  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  ids.forEach(function (id) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);
  });
})();
