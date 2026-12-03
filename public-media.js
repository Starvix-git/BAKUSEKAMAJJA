(() => {
    const config = window.FARM_SUPABASE_CONFIG;
    let sdkPromise;

    function isConfigured() {
        return Boolean(
            config
            && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || '')
            && config.anonKey
            && !config.anonKey.includes('YOUR_')
        );
    }

    function createClient() {
        if (!isConfigured()) {
            throw new Error('Add your Supabase project URL and public anon key to supabase-config.js.');
        }

        if (!window.supabase || typeof window.supabase.createClient !== 'function') {
            throw new Error('The Supabase client could not load. Check your internet connection and reload.');
        }

        return window.supabase.createClient(config.url, config.anonKey);
    }

    function loadSdk() {
        if (window.supabase && typeof window.supabase.createClient === 'function') {
            return Promise.resolve();
        }

        if (!sdkPromise) {
            sdkPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
                script.onload = () => {
                    if (window.supabase && typeof window.supabase.createClient === 'function') {
                        resolve();
                    } else {
                        reject(new Error('The Supabase client could not load.'));
                    }
                };
                script.onerror = () => reject(new Error('The Supabase client could not load. Check your internet connection and reload.'));
                document.head.appendChild(script);
            });
        }

        return sdkPromise;
    }

    function getYoutubeVideoId(value) {
        try {
            const url = new URL(value);
            const hostname = url.hostname.replace(/^www\./, '').toLowerCase();
            let videoId = '';

            if (hostname === 'youtu.be') {
                videoId = url.pathname.split('/').filter(Boolean)[0] || '';
            } else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(hostname)) {
                videoId = url.searchParams.get('v') || '';

                if (!videoId) {
                    const match = url.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]+)/);
                    videoId = match ? match[1] : '';
                }
            }

            return /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : '';
        } catch (error) {
            return '';
        }
    }

    window.FarmContent = {
        createClient,
        getYoutubeVideoId,
        loadSdk,
        isConfigured
    };

    if (!isConfigured()) {
        return;
    }

    let client;

    async function loadFryerListings() {
        const container = document.getElementById('fryer-listings');
        const status = document.getElementById('fryer-listings-status');

        if (!container || !status) {
            return;
        }

        try {
            const { data, error } = await client
                .from('fryer_listings')
                .select('id, name, description, price_ugx, image_path')
                .order('created_at', { ascending: false });

            if (error) {
                throw error;
            }

            container.replaceChildren();

            data.forEach((listing) => {
                const card = document.createElement('article');
                card.className = 'fryer-card';

                const image = document.createElement('img');
                image.src = client.storage.from('farm-media').getPublicUrl(listing.image_path).data.publicUrl;
                image.alt = listing.name;
                image.loading = 'lazy';
                card.appendChild(image);

                const details = document.createElement('div');
                details.className = 'fryer-card-details';

                const name = document.createElement('h3');
                name.textContent = listing.name;
                details.appendChild(name);

                const description = document.createElement('p');
                description.textContent = listing.description;
                details.appendChild(description);

                const price = document.createElement('p');
                price.className = 'fryer-price';
                price.textContent = listing.price_ugx === null
                    ? 'Contact for price'
                    : `UGX ${new Intl.NumberFormat('en-US').format(listing.price_ugx)}`;
                details.appendChild(price);

                const orderLink = document.createElement('a');
                orderLink.className = 'btn';
                orderLink.href = `https://wa.me/256785082059?text=${encodeURIComponent(`Hello, I am interested in ${listing.name}. Please tell me about availability.`)}`;
                orderLink.textContent = 'Ask on WhatsApp';
                details.appendChild(orderLink);

                card.appendChild(details);
                container.appendChild(card);
            });

            status.textContent = data.length ? '' : 'No fryer chickens are listed yet. Please contact us to ask about availability.';
        } catch (error) {
            status.textContent = 'Fryer listings could not load. Please try again later.';
            console.error('Could not load fryer listings:', error);
        }
    }

    async function loadGalleryMedia() {
        const photoGrid = document.getElementById('uploaded-photo-grid');
        const photoStatus = document.getElementById('uploaded-photos-status');
        const videoGrid = document.getElementById('uploaded-video-grid');
        const videoStatus = document.getElementById('uploaded-videos-status');

        if (!photoGrid && !videoGrid && !document.querySelector('.hero-slideshow')) {
            return;
        }

        try {
            const { data, error } = await client
                .from('gallery_media')
                .select('id, title, media_type, storage_path, video_url, show_on_home, created_at')
                .order('created_at', { ascending: false });

            if (error) {
                throw error;
            }

            const images = data.filter((item) => item.media_type === 'image');
            const videos = data.filter((item) => item.media_type === 'video');

            if (photoGrid) {
                photoGrid.replaceChildren();

                images.forEach((item) => {
                    const card = document.createElement('article');
                    card.className = 'gallery-card uploaded-photo-card';

                    const image = document.createElement('img');
                    image.src = client.storage.from('farm-media').getPublicUrl(item.storage_path).data.publicUrl;
                    image.alt = item.title;
                    image.loading = 'lazy';
                    card.appendChild(image);

                    const caption = document.createElement('p');
                    caption.textContent = item.title;
                    card.appendChild(caption);
                    photoGrid.appendChild(card);
                });
            }

            if (photoStatus) {
                photoStatus.textContent = images.length ? '' : 'No new photos have been uploaded yet.';
            }

            if (videoGrid) {
                videoGrid.replaceChildren();

                videos.forEach((item) => {
                    const videoId = window.FarmContent.getYoutubeVideoId(item.video_url);

                    if (!videoId) {
                        return;
                    }

                    const card = document.createElement('div');
                    card.className = 'video-card uploaded-video-card';

                    const frame = document.createElement('iframe');
                    frame.src = `https://www.youtube-nocookie.com/embed/${videoId}`;
                    frame.title = item.title;
                    frame.loading = 'lazy';
                    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
                    frame.allowFullscreen = true;
                    card.appendChild(frame);
                    videoGrid.appendChild(card);
                });
            }

            if (videoStatus) {
                videoStatus.textContent = videos.length ? '' : 'No videos have been added yet.';
            }

            const homePhotos = images
                .filter((item) => item.show_on_home)
                .map((item) => ({
                    url: client.storage.from('farm-media').getPublicUrl(item.storage_path).data.publicUrl
                }));

            if (homePhotos.length) {
                if (typeof window.setHomeSlideshowPhotos === 'function') {
                    window.setHomeSlideshowPhotos(homePhotos);
                } else {
                    window.pendingHomeSlideshowPhotos = homePhotos;
                }
            }
        } catch (error) {
            if (photoStatus) {
                photoStatus.textContent = 'Farm photos could not load. Please try again later.';
            }
            if (videoStatus) {
                videoStatus.textContent = 'Farm videos could not load. Please try again later.';
            }
            console.error('Could not load farm gallery media:', error);
        }
    }

    loadSdk()
        .then(() => {
            client = createClient();
            return Promise.all([loadFryerListings(), loadGalleryMedia()]);
        })
        .catch((error) => {
            document.querySelectorAll('[data-content-status]').forEach((element) => {
                element.textContent = error.message;
            });
            console.error('Farm content setup error:', error);
        });
})();