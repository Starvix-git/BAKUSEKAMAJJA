document.querySelectorAll('.nav-toggle').forEach((toggle) => {
    const navigation = document.getElementById(toggle.getAttribute('aria-controls'));
    const topbar = toggle.closest('.topbar');

    toggle.addEventListener('click', () => {
        const isOpen = topbar.classList.toggle('menu-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
    });

    navigation.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
            topbar.classList.remove('menu-open');
            toggle.setAttribute('aria-expanded', 'false');
        });
    });
});
