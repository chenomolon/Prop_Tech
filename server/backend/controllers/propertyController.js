const supabase = require('../config/supabase');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_PROPERTY_TYPES = [
    'villa',
    'apartment',
    'townhouse',
    'loft',
    'maisonette',
    'bungalow'
]

// Helper prevent image url from receiving a video
// Decided to let image_url be both either a video or image
// function isVideoUrl(url) {
//     return typeof url === 'string' && /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
// }

// GET all available properties (with optional filters for Member 2's Catalog)
const getAllProperties = async (req, res) => {
    try {
        const { location, minCompletion, maxPrice } = req.query;

        // Validate minimum completion percentage
        if (minCompletion !== undefined) {
            const completion = Number(minCompletion);

            if (
                !Number.isFinite(completion) ||
                completion < 0 ||
                completion > 100
            ) {
                return res.status(400).json({
                    error: "Completion percentage must be a number between 0 and 100."
                });
            }
        }

        // Validate maximum property price
        if (maxPrice !== undefined) {
            const price = Number(maxPrice);

            if (!Number.isFinite(price) || price < 0) {
                return res.status(400).json({
                    error: "Maximum price must be a valid positive number."
                });
            }
        }

        //Supabase query
        let query = supabase
            .from('properties')
            .select(`
                *,
                profiles:developer_id (full_name, verification_status)
            `)
            .eq('status', 'available')
            .order('created_at', { ascending: false });

        // Apply location filter
        if (location) {
            query = query.ilike('location', `%${location}%`);
        }

        // Apply minimum completion filter
        if (minCompletion !== undefined) {
            query = query.gte(
                'completion_percentage',
                Number(minCompletion)
            );
        }

        // Apply maximum price filter
        if (maxPrice !== undefined) {
            query = query.lte(
                'price',
                Number(maxPrice)
            );
        }

        // Execute query
        const { data, error } = await query;

        if (error) throw error;

        // Return properties
        return res.status(200).json({
            properties: data
        });

    } catch (err) {
        console.error('Error fetching properties:', err);

        return res.status(500).json({
            error: 'An error occurred while retrieving properties.'
        });
    }
};

// GET single property + its customization options (for Member 3's Property Detail Page)
const getPropertyById = async (req, res) => {
    try {
        const { id } = req.params;

        const { data: property, error: propError } = await supabase
            .from('properties')
            .select(`
                *,
                profiles:developer_id (full_name, phone_number, verification_status),
                customization_options (*)
            `)
            .eq('id', id)
            .single();

        if (propError) throw propError;
        if (!property) return res.status(404).json({ error: 'Property not found.' });

        res.status(200).json({ property });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// POST create a new property + customization options (for Member 4's Developer Dashboard)
const createProperty = async (req, res) => {
    try {
        if (req.userRole !== 'developer') {
            return res.status(403).json({ error: 'Only developers can post properties.' });
        }

        const { title, description, price, completion_percentage, location, property_type, image_url, media_urls, options } = req.body;

        // 1. Validate required fields & types
        if (!title || typeof title !== 'string' || !title.trim()) {
            return res.status(400).json({ error: 'Property title is required.' });
        }
        if (!location || typeof location !== 'string' || !location.trim()) {
            return res.status(400).json({ error: 'Property location is required.' });
        }

        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({ error: 'Price must be a positive number.' });
        }

        const completionNum = Number(completion_percentage);
        if (!Number.isInteger(completionNum) || completionNum < 0 || completionNum > 100) {
            return res.status(400).json({
                error: 'completion_percentage must be an integer between 0 and 100.'
            });
        }

        // Normalize and validate property_type
        const normalizedType = typeof property_type === 'string'
            ? property_type.trim().toLowerCase()
            : 'apartment';
        if (!ALLOWED_PROPERTY_TYPES.includes(normalizedType)) {
            return res.status(400).json({
                error: `Invalid property_type. Allowed values: ${ALLOWED_PROPERTY_TYPES.join(', ')}`
            });
        }

        // 2. Sanitize media_urls (keep only valid non-empty strings)
        const cleanMediaUrls = Array.isArray(media_urls)
            ? media_urls
                .filter(url => typeof url === 'string' && url.trim().length > 0)
                .map(url => url.trim())
            : [];

        // 3. Determine safe cover image_url (never allow a video file in image_url)
        // let coverImage = '';
        // if (typeof image_url === 'string' && image_url.trim().length > 0) {
        //     if (isVideoUrl(image_url.trim())) {
        //         return res.status(400).json({
        //             error: 'image_url cannot be a video file. Use media_urls for videos.'
        //         });
        //     }
        //     coverImage = image_url.trim();
        // } else if (cleanMediaUrls.length > 0) {
        //     const firstImage = cleanMediaUrls.find(url => !isVideoUrl(url));
        //     if (firstImage) coverImage = firstImage;
        // }

        //3. Determine media URL for image_url (now accepts both images and videos)
        let coverMedia = '';
        if (typeof image_url === 'string' && image_url.trim().length > 0) {
            coverMedia = image_url.trim();
        } else if (cleanMediaUrls.length > 0) {
            coverMedia = cleanMediaUrls[0]
        }

        // Ensure coverImage is also present in media_urls if provided
        const finalMediaUrls = coverMedia && !cleanMediaUrls.includes(coverMedia)
            ? [coverMedia, ...cleanMediaUrls]
            : cleanMediaUrls;

        // 4. Insert the property
        const { data: newProperty, error: propError } = await supabase
            .from('properties')
            .insert([{
                developer_id: req.user.id,
                title: title.trim(),
                description: typeof description === 'string' ? description.trim() : '',
                price: numericPrice,
                completion_percentage: completionNum,
                location: location.trim(),
                property_type: normalizedType,
                image_url: coverMedia,
                media_urls: finalMediaUrls
            }])
            .select()
            .single();

        if (propError) throw propError;

        // 5. Insert customization options if provided
        if (options && Array.isArray(options) && options.length > 0) {
            const formattedOptions = options.map(opt => ({
                property_id: newProperty.id,
                category: String(opt.category).trim(),
                name: String(opt.name).trim(),
                price_adjustment: Number(opt.price_adjustment) || 0
            }));

            if (formattedOptions.length > 0) {
                const { error: optError } = await supabase
                    .from('customization_options')
                    .insert(formattedOptions);

                if (optError) throw optError;
            }
        }

        res.status(201).json({ 
            message: 'Property created successfully!', 
            property: newProperty 
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// POST save buyer customization selections (for Member 3's Configurator)
async function saveBuyerSelections(req, res) {
  try {
    const buyerId = req.user?.id;
    if (!buyerId) {
      return res.status(401).json({ error: "Authentication required." });
    }

    const { property_id, option_ids, custom_notes } = req.body || {};

    if (!property_id) {
      return res.status(400).json({ error: "property_id is required." });
    }

    const normalizedOptionIds = Array.isArray(option_ids)
  ? [...new Set(
      option_ids
        .map((id) => String(id).trim())
        .filter((id) => UUID_REGEX.test(id))
    )]
  : [];

const normalizedNotes =
  typeof custom_notes === "string" && custom_notes.trim().length > 0
    ? custom_notes.trim().slice(0, 2000)
    : null;

    if (normalizedOptionIds.length === 0 && !normalizedNotes) {
      return res.status(400).json({
        error: "Provide at least one customization option or custom notes."
      });
    }

    // Replace prior selections for this buyer & property so re-submitting stays idempotent
    const { error: deleteError } = await supabase
      .from("buyer_selections")
      .delete()
      .eq("property_id", property_id)
      .eq("buyer_id", buyerId);

    if (deleteError) {
      console.error("Failed to clear previous buyer selections:", deleteError);
      return res.status(500).json({ error: "Failed to update existing selections." });
    }

    let insertedRows = [];

    if (normalizedOptionIds.length > 0) {
      const rowsToInsert = normalizedOptionIds.map((optionId, index) => {
        const row = {
          property_id,
          buyer_id: buyerId,
          option_id: optionId
        };
        // Attach custom_notes on the first row if the column exists in buyer_selections
        if (normalizedNotes && index === 0) {
          row.custom_notes = normalizedNotes;
        }
        return row;
      });

      const { data, error: insertError } = await supabase
        .from("buyer_selections")
        .insert(rowsToInsert)
        .select();

      // Fallback if custom_notes column isn't added yet in buyer_selections
      if (insertError && normalizedNotes && /custom_notes/i.test(insertError.message || "")) {
        const fallbackRows = normalizedOptionIds.map((optionId) => ({
          property_id,
          buyer_id: buyerId,
          option_id: optionId
        }));
        const retry = await supabase
          .from("buyer_selections")
          .insert(fallbackRows)
          .select();

        if (retry.error) {
          console.error("Failed to insert buyer selections:", retry.error);
          return res.status(500).json({ error: "Failed to save customization selections." });
        }
        insertedRows = retry.data || [];
      } else if (insertError) {
        console.error("Failed to insert buyer selections:", insertError);
        return res.status(500).json({ error: "Failed to save customization selections." });
      } else {
        insertedRows = data || [];
      }
    } else if (normalizedNotes) {
      // Buyer submitted custom notes only, without selecting a catalog option
      const { data, error: noteInsertError } = await supabase
        .from("buyer_selections")
        .insert([
          {
            property_id,
            buyer_id: buyerId,
            option_id: null,
            custom_notes: normalizedNotes
          }
        ])
        .select();

      if (noteInsertError) {
        console.error("Failed to save custom notes:", noteInsertError);
        return res.status(400).json({
          error:
            "Could not save custom notes alone. Ensure buyer_selections allows null option_id and has a custom_notes column."
        });
      }
      insertedRows = data || [];
    }

    return res.status(200).json({
      message: "Customizations saved successfully.",
      property_id,
      option_ids: normalizedOptionIds,
      custom_notes: normalizedNotes,
      selections: insertedRows
    });
  } catch (err) {
    console.error("Unexpected error in saveBuyerSelections:", err);
    return res.status(500).json({ error: "Internal server error." });
  }
}

async function getReceivedCustomizations(req, res) {
  try {
    const developerId = req.user?.id;
    if (!developerId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    // 1. Fetch listings owned by this developer
    const { data: devProperties, error: propError } = await supabase
      .from('properties')
      .select('id, title, location, price, image_url, media_urls')
      .eq('developer_id', developerId);

    if (propError) {
      console.error('getReceivedCustomizations properties error:', propError);
      return res.status(500).json({ error: 'Failed to load developer properties.' });
    }

    if (!devProperties || devProperties.length === 0) {
      return res.status(200).json({ customizations: [], requests: [] });
    }

    const propMap = new Map(devProperties.map((p) => [String(p.id), p]));
    const propIds = devProperties.map((p) => p.id);

    // 2. Fetch buyer selections for those properties
    const { data: selections, error: selError } = await supabase
      .from('buyer_selections')
      .select('id, property_id, buyer_id, option_id, custom_notes, created_at')
      .in('property_id', propIds)
      .order('created_at', { ascending: false });

    if (selError) {
      console.error('getReceivedCustomizations selections error:', selError);
      return res.status(500).json({ error: 'Failed to load received customizations.' });
    }

    const rows = selections || [];
    const optionIds = [...new Set(rows.map((r) => r.option_id).filter(Boolean))];
    const buyerIds = [...new Set(rows.map((r) => r.buyer_id).filter(Boolean))];

    // 3. Optionally enrich with option details & buyer profile names/emails
    let optionsMap = new Map();
    if (optionIds.length > 0) {
      const { data: opts } = await supabase
        .from('customization_options')
        .select('id, category, name, price_adjustment')
        .in('id', optionIds);
      if (Array.isArray(opts)) {
        optionsMap = new Map(opts.map((o) => [String(o.id), o]));
      }
    }

    let profilesMap = new Map();
    if (buyerIds.length > 0) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', buyerIds);
      if (Array.isArray(profs)) {
        profilesMap = new Map(profs.map((pr) => [String(pr.id), pr]));
      }
    }

    // Replace `const formatted = rows.map(...)` with this grouped block:
    const groupedMap = new Map();

    for (const item of rows) {
      const prop = propMap.get(String(item.property_id)) || {};
      const opt = item.option_id ? optionsMap.get(String(item.option_id)) : null;
      const buyer = item.buyer_id ? profilesMap.get(String(item.buyer_id)) : null;
      const key = `${item.buyer_id || 'unknown'}::${item.property_id}`;

      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          id: item.id,
          property_id: item.property_id,
          property_title: prop.title || 'Property',
          location: prop.location || '',
          buyer_id: item.buyer_id,
          buyer_name: buyer?.full_name || buyer?.email || 'Buyer',
          buyer_email: buyer?.email || null,
          choices: [],
          custom_notes: null,
          created_at: item.created_at
        });
      }

      const entry = groupedMap.get(key);
      if (opt) {
        entry.choices.push({
          category: opt.category || 'Selection',
          name: opt.name,
          price_adjustment: Number(opt.price_adjustment) || 0
        });
      }
      if (item.custom_notes && !entry.custom_notes) {
        entry.custom_notes = item.custom_notes;
      }
    }

    const formatted = [...groupedMap.values()];

    return res.status(200).json({
      customizations: formatted,
      requests: formatted
    });
  } catch (err) {
    console.error('Unexpected getReceivedCustomizations error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
}

module.exports = {
    getAllProperties,
    getPropertyById,
    createProperty,
    saveBuyerSelections,
    getReceivedCustomizations
};