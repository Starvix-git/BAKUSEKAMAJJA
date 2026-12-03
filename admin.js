(() => {
    // Cache dashboard elements and retain the authenticated client state.
    const status = document.getElementById('admin-status');
    const loginPanel = document.getElementById('admin-login-panel');
    const loginForm = document.getElementById('admin-login-form');
    const dashboard = document.getElementById('admin-dashboard');
    const accountEmail = document.getElementById('admin-account-email');
    const signOutButton = document.getElementById('admin-signout');
    const loginButton = loginForm.querySelector('button[type="submit"]');
    let client;
    let signedInUser;

    loginButton.disabled = true;

    // Display connection, authentication, and content-operation feedback.
    function showStatus(message, isError) {
        status.textContent = message;
        status.classList.toggle('is-error', Boolean(isError));
    }

    // Disable each form's submit control while its request is running.
    function setFormBusy(form, busy) {
        form.querySelectorAll('button[type="submit"]').forEach((button) => {
            button.disabled = busy;
        });
    }

    // Validate an image and store it under the signed-in admin's folder.
    async function uploadImage(file) {
        const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];

        if (!file || !supportedTypes.includes(file.type)) {
            throw new Error('Choose a JPG, PNG, or WebP image.');
        }

        if (file.size > 8 * 1024 * 1024) {
            throw new Error('Images must be 8 MB or smaller.');
        }

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
        const path = `${signedInUser.id}/${Date.now()}-${safeName}`;
        const { error } = await client.storage
            .from('farm-media')
            .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });

        if (error) {
            throw error;
        }

        return path;
    }

    // Remove an uploaded image from the public media bucket.
    async function removeUploadedFile(path) {
        const { error } = await client.storage.from('farm-media').remove([path]);
        if (error) {
            throw error;
        }
    }

    // Check the email allowlist before granting access to the dashboard.
    async function verifyAdmin(user) {
        const { data, error } = await client
            .from('farm_admins')
            .select('email')
            .eq('email', user.email.toLowerCase())
            .maybeSingle();

        if (error) {
            throw error;
        }

        if (!data) {
            await client.auth.signOut();
            throw new Error('This account is not an approved farm admin. Add its email to the farm_admins table using the setup guide.');
        }

        signedInUser = user;
        accountEmail.textContent = user.email;
        dashboard.hidden = false;
        loginPanel.hidden = true;
        showStatus('You are signed in. Changes you publish will appear on the website.', false);
        try {
            await refreshLists();
        } catch (error) {
            showStatus(`Signed in, but the content list could not load: ${error.message}`, true);
        }
    }

    // Create a text-safe dashboard row with a confirmed delete action.
    function createListItem(label, deleteLabel, onDelete) {
        const item = document.createElement('div');
        item.className = 'admin-list-item';

        const description = document.createElement('p');
        description.textContent = label;
        item.appendChild(description);

        const deleteButton = document.createElement('button');
        deleteButton.className = 'admin-delete';
        deleteButton.type = 'button';
        deleteButton.textContent = deleteLabel;
        deleteButton.addEventListener('click', async () => {
            if (!window.confirm(`Delete "${label}" from the website?`)) {
                return;
            }

            deleteButton.disabled = true;
            showStatus('Removing content...', false);
            try {
                await onDelete();
            } catch (error) {
                showStatus(error.message || 'Could not remove this item.', true);
                try {
                    await refreshLists();
                } catch (refreshError) {
                    showStatus(`${error.message} The list could not refresh: ${refreshError.message}`, true);
                }
                deleteButton.disabled = false;
                return;
            }

            try {
                showStatus('Content removed.', false);
                await refreshLists();
            } catch (error) {
                showStatus(`Content was removed, but the list could not refresh: ${error.message}`, true);
            }
        });
        item.appendChild(deleteButton);
        return item;
    }

    // Fetch current fryer listings and gallery media, then render the lists.
    async function refreshLists() {
        const [fryerResult, mediaResult] = await Promise.all([
            client.from('fryer_listings').select('id, name, price_ugx, image_path').order('created_at', { ascending: false }),
            client.from('gallery_media').select('id, title, media_type, storage_path').order('created_at', { ascending: false })
        ]);

        if (fryerResult.error) {
            throw fryerResult.error;
        }
        if (mediaResult.error) {
            throw mediaResult.error;
        }

        const fryerList = document.getElementById('fryer-admin-list');
        const photoList = document.getElementById('photo-admin-list');
        const videoList = document.getElementById('video-admin-list');
        fryerList.replaceChildren();
        photoList.replaceChildren();
        videoList.replaceChildren();

        fryerResult.data.forEach((listing) => {
            const price = listing.price_ugx === null
                ? 'contact for price'
                : `UGX ${new Intl.NumberFormat('en-US').format(listing.price_ugx)}`;
            fryerList.appendChild(createListItem(
                `${listing.name} — ${price}`,
                'Delete',
                async () => {
                    const { error } = await client.from('fryer_listings').delete().eq('id', listing.id);
                    if (error) {
                        throw error;
                    }

                    await removeUploadedFile(listing.image_path);
                }
            ));
        });

        mediaResult.data.forEach((media) => {
            const targetList = media.media_type === 'image' ? photoList : videoList;
            targetList.appendChild(createListItem(
                media.title,
                'Delete',
                async () => {
                    const { error } = await client.from('gallery_media').delete().eq('id', media.id);
                    if (error) {
                        throw error;
                    }

                    if (media.storage_path) {
                        await removeUploadedFile(media.storage_path);
                    }
                }
            ));
        });
    }

    // Insert the database record after upload, and clean up if insertion fails.
    async function saveUploadedImage(file, table, record) {
        const path = await uploadImage(file);

        try {
            const { error } = await client.from(table).insert({ ...record, image_path: path });
            if (error) {
                throw error;
            }
        } catch (error) {
            try {
                await removeUploadedFile(path);
            } catch (cleanupError) {
                throw new Error(`${error.message} The uploaded photo also could not be removed: ${cleanupError.message}`);
            }
            throw error;
        }
    }

    // Share busy-state, error reporting, and list refresh behavior across forms.
    async function handleSubmit(form, messageElement, action, successMessage) {
        setFormBusy(form, true);
        messageElement.textContent = 'Saving...';
        messageElement.classList.remove('is-error');

        try {
            try {
                await action();
                form.reset();
                messageElement.textContent = successMessage;
            } catch (error) {
                messageElement.textContent = error.message || 'Could not save this item.';
                messageElement.classList.add('is-error');
                return;
            }

            try {
                await refreshLists();
            } catch (error) {
                messageElement.textContent = `${successMessage} The item list could not refresh: ${error.message}`;
                messageElement.classList.add('is-error');
            }
        } finally {
            setFormBusy(form, false);
        }
    }

    // Load Supabase only after configuration is present and restore any session.
    async function initialize() {
        if (!window.FarmContent || !window.FarmContent.isConfigured()) {
            showStatus('Before signing in, follow the setup guide to create your Supabase project and add its public URL and anon key to supabase-config.js.', true);
            return;
        }

        try {
            await window.FarmContent.loadSdk();
            client = window.FarmContent.createClient();
            loginButton.disabled = false;
            const { data, error } = await client.auth.getSession();

            if (error) {
                throw error;
            }

            if (data.session) {
                await verifyAdmin(data.session.user);
            } else {
                showStatus('Sign in with the farm admin account you created in Supabase.', false);
            }
        } catch (error) {
            showStatus(error.message || 'Could not connect to Supabase.', true);
        }
    }

    // Authenticate with Supabase, then confirm the account is an approved admin.
    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFormBusy(loginForm, true);
        showStatus('Signing in...', false);

        try {
            const { data, error } = await client.auth.signInWithPassword({
                email: document.getElementById('admin-email').value.trim(),
                password: document.getElementById('admin-password').value
            });

            if (error) {
                throw error;
            }

            await verifyAdmin(data.user);
        } catch (error) {
            showStatus(error.message || 'Sign-in failed.', true);
        } finally {
            setFormBusy(loginForm, false);
        }
    });

    // End the current session and return to the sign-in panel.
    signOutButton.addEventListener('click', async () => {
        signOutButton.disabled = true;
        try {
            const { error } = await client.auth.signOut();
            if (error) {
                throw error;
            }

            dashboard.hidden = true;
            loginPanel.hidden = false;
            signedInUser = null;
            showStatus('You have signed out.', false);
        } catch (error) {
            showStatus(error.message || 'Could not sign out.', true);
        } finally {
            signOutButton.disabled = false;
        }
    });

    // Validate fryer pricing and publish the listing with its photo.
    document.getElementById('fryer-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const priceValue = document.getElementById('fryer-price').value;
        const price = priceValue === '' ? null : Number(priceValue);

        if (price !== null && (!Number.isInteger(price) || price < 0)) {
            document.getElementById('fryer-admin-status').textContent = 'Enter a whole-number price in UGX, or leave it blank.';
            return;
        }

        handleSubmit(
            form,
            document.getElementById('fryer-admin-status'),
            () => saveUploadedImage(
                document.getElementById('fryer-photo').files[0],
                'fryer_listings',
                {
                    name: document.getElementById('fryer-name').value.trim(),
                    description: document.getElementById('fryer-description').value.trim(),
                    price_ugx: price
                }
            ),
            'Fryer listing published.'
        );
    });

    // Upload a photo and optionally include it in the homepage slideshow.
    document.getElementById('photo-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.currentTarget;

        handleSubmit(
            form,
            document.getElementById('photo-admin-status'),
            () => saveUploadedImage(
                document.getElementById('photo-file').files[0],
                'gallery_media',
                {
                    title: document.getElementById('photo-title').value.trim(),
                    media_type: 'image',
                    show_on_home: document.getElementById('photo-show-home').checked,
                    video_url: null
                }
            ),
            'Photo uploaded.'
        );
    });

    // Store a validated YouTube link instead of uploading a large video file.
    document.getElementById('video-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const message = document.getElementById('video-admin-status');
        const videoUrl = document.getElementById('video-url').value.trim();

        if (!window.FarmContent.getYoutubeVideoId(videoUrl)) {
            message.textContent = 'Enter a valid YouTube video link.';
            message.classList.add('is-error');
            return;
        }

        handleSubmit(
            form,
            message,
            async () => {
                const { error } = await client.from('gallery_media').insert({
                    title: document.getElementById('video-title').value.trim(),
                    media_type: 'video',
                    storage_path: null,
                    video_url: videoUrl,
                    show_on_home: false
                });

                if (error) {
                    throw error;
                }
            },
            'Video added to the gallery.'
        );
    });

    initialize();
})();