const supabase = require('../config/supabase');

// Same list as propertyController.js
const ALLOWED_PROPERTY_TYPES = ['villa', 'apartment', 'townhouse', 'loft', 'maisonette', 'bungalow'];

//const isVideoUrl = (url) => typeof url === 'string' && /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);

// Loads a property and checks the logged-in developer owns it.
// Returns the property, or sends the error response and returns null.
async function loadOwnedProperty(req, res) {
    if (req.userRole !== 'developer') {
        res.status(403).json({ error: 'Only developers can manage properties.' });
        return null;
    }
    const { data: property, error } = await supabase
        .from('properties')
        .select('id, developer_id, status')
        .eq('id', req.params.id)
        .single();

    if (error || !property) {
        res.status(404).json({ error: 'Property not found.' });
        return null;
    }
    if (property.developer_id !== req.user.id) {
        res.status(403).json({ error: 'You can only change your own properties.' });
        return null;
    }
    if (property.status !== 'available') {
        res.status(409).json({ error: 'Only available properties can be changed.' });
        return null;
    }
    return property;
}

// GET /api/properties/mine - every property posted by the logged-in developer (any status)
// IMPORTANT: register this route BEFORE router.get('/properties/:id'), or ':id' will swallow "mine".
const getMyListings = async (req, res) => {
    try {
        if (req.userRole !== 'developer') {
            return res.status(403).json({ error: 'Only developers have listings.' });
        }
        const { data, error } = await supabase
            .from('properties')
            .select('*')
            .eq('developer_id', req.user.id)
            .order('created_at', { ascending: false });

        if (error) throw error;
        res.status(200).json({ properties: data });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// PUT /api/properties/:id - update fields on one of the developer's available properties
const updateProperty = async (req, res) => {
    try {
        const property = await loadOwnedProperty(req, res);
        if (!property) return;

        const { title, description, price, completion_percentage, location, property_type, image_url, media_urls } = req.body;
        const updates = {};

        if (title !== undefined) {
            if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'Property title is required.' });
            updates.title = title.trim();
        }
        if (location !== undefined) {
            if (typeof location !== 'string' || !location.trim()) return res.status(400).json({ error: 'Property location is required.' });
            updates.location = location.trim();
        }
        if (description !== undefined) {
            updates.description = typeof description === 'string' ? description.trim() : '';
        }
        if (price !== undefined) {
            const numericPrice = Number(price);
            if (!Number.isFinite(numericPrice) || numericPrice <= 0) return res.status(400).json({ error: 'Price must be a positive number.' });
            updates.price = numericPrice;
        }
        if (completion_percentage !== undefined) {
            const completion = Number(completion_percentage);
            if (!Number.isInteger(completion) || completion < 0 || completion > 100) {
                return res.status(400).json({ error: 'completion_percentage must be an integer between 0 and 100.' });
            }
            updates.completion_percentage = completion;
        }
        if (property_type !== undefined) {
            const type = typeof property_type === 'string' ? property_type.trim().toLowerCase() : '';
            if (!ALLOWED_PROPERTY_TYPES.includes(type)) {
                return res.status(400).json({ error: `Invalid property_type. Allowed values: ${ALLOWED_PROPERTY_TYPES.join(', ')}` });
            }
            updates.property_type = type;
        }
        if (image_url !== undefined) {
            const url = typeof image_url === 'string' ? image_url.trim() : '';
            if (isVideoUrl(url)) return res.status(400).json({ error: 'image_url cannot be a video file.' });
            updates.image_url = url;
        }
        if (media_urls !== undefined) {
            updates.media_urls = Array.isArray(media_urls)
            ? media_urls.filter(u => typeof u === 'string' && u.trim().length > 0).map(u => u.trim())
            : [];
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: 'No valid fields to update.' });
        }

        const { data, error } = await supabase
            .from('properties')
            .update(updates)
            .eq('id', property.id)
            .select()
            .single();

        if (error) throw error;
        res.status(200).json({ message: 'Property updated.', property: data });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// DELETE /api/properties/:id - remove one of the developer's available properties
const deleteProperty = async (req, res) => {
    try {
        const property = await loadOwnedProperty(req, res);
        if (!property) return;

        // Remove rows that point at the property first
        await supabase.from('buyer_selections').delete().eq('property_id', property.id);
        await supabase.from('customization_options').delete().eq('property_id', property.id);

        const { error } = await supabase.from('properties').delete().eq('id', property.id);
        if (error) {
            return res.status(409).json({ error: 'This property has payment records and cannot be deleted.' });
        }
        res.status(200).json({ message: 'Property deleted.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// GET /api/purchases/me - the buyer's bookings: one entry per property they have paid (or tried to pay) for
const getMyPurchases = async (req, res) => {
    try {
        const { data: transactions, error: txError } = await supabase
            .from('transactions')
            .select('*, properties(title, location, price, image_url, completion_percentage, status)')
            .eq('buyer_id', req.user.id);

        if (txError) throw txError;

        const { data: selections, error: selError } = await supabase
            .from('buyer_selections')
            .select('property_id, customization_options(category, name, price_adjustment)')
            .eq('buyer_id', req.user.id);

        if (selError) throw selError;

        const byProperty = new Map();
        for (const tx of transactions || []) {
            const prop = tx.properties || {};
            if (!byProperty.has(tx.property_id)) {
                byProperty.set(tx.property_id, {
                    property_id: tx.property_id,
                    property_title: prop.title,
                    location: prop.location,
                    price: prop.price,
                    image_url: prop.image_url,
                    completion_percentage: prop.completion_percentage,
                    property_status: prop.status,
                    payment_status: tx.payment_status,
                    amount_paid: 0,
                    receipt_number: null,
                    booked_at: tx.created_at || null,
                    customizations: [],
                    _latest: tx.created_at || '',
                });
            }
            const entry = byProperty.get(tx.property_id);
            if (tx.payment_status === 'completed') {
                entry.amount_paid += Number(tx.amount) || 0;
                entry.receipt_number = tx.receipt_number || entry.receipt_number;
                if (tx.created_at) entry.booked_at = tx.created_at;
            }
            // Show the most important status: completed beats pending beats failed
            const rank = { completed: 3, pending: 2, failed: 1 };
            if ((rank[tx.payment_status] || 0) > (rank[entry.payment_status] || 0)) {
                entry.payment_status = tx.payment_status;
            }
            if ((tx.created_at || '') > entry._latest) {
                entry._latest = tx.created_at;
                if (!entry.booked_at && tx.created_at) entry.booked_at = tx.created_at;
            }
        }

        for (const sel of selections || []) {
            const entry = byProperty.get(sel.property_id);
            if (entry && sel.customization_options) entry.customizations.push(sel.customization_options);
        }

        const purchases = [...byProperty.values()]
            .sort((a, b) => String(b._latest).localeCompare(String(a._latest)))
            .map(({ _latest, ...rest }) => rest);

        res.status(200).json({ purchases });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

module.exports = { getMyListings, updateProperty, deleteProperty, getMyPurchases };