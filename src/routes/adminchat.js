const express = require('express');
const router = express.Router();
const { ObjectId } = require('mongodb');
const { connectToMongo } = require('../database/mongodb');

const escapeRegex = (s = '') => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/Scenario_history/:user_id', async (req, res) => {
  const { user_id } = req.params;
  try {
    const db = await connectToMongo();
    const results = await db.collection('Scenario_history')
      .find({ user_id: user_id })
      .sort({ Date: -1 })
      .toArray();

    if (results.length > 0) {
      res.json(results);
    } else {
      res.status(404).json({ error: 'Documents not found' });
    }
  } catch (err) {
    console.error('Error fetching documents:', err);
    res.status(500).json({ error: 'An error occurred' });
  }
});

router.get('/Draft_history/:user_id', async (req, res) => {
  const { user_id } = req.params;
  try {
    const db = await connectToMongo();
    const results = await db.collection('Draft_history')
      .find({ user_id: user_id })
      .sort({ Date: -1 })
      .toArray();

    if (results.length > 0) {
      res.json(results);
    } else {
      res.status(404).json({ error: 'Documents not found' });
    }
  } catch (err) {
    console.error('Error fetching documents:', err);
    res.status(500).json({ error: 'An error occurred' });
  }
});

router.get('/Crossquestions_history/:user_id', async (req, res) => {
  const { user_id } = req.params;
  try {
    const db = await connectToMongo();
    const results = await db.collection('Crossquestions_history')
      .find({ user_id: user_id })
      .sort({ Date: -1 })
      .toArray();

    if (results.length > 0) {
      res.json(results);
    } else {
      res.status(404).json({ error: 'Documents not found' });
    }
  } catch (err) {
    console.error('Error fetching documents:', err);
    res.status(500).json({ error: 'An error occurred' });
  }
});

router.get('/Relevant_judgements/:user_id', async (req, res) => {
  const { user_id } = req.params;
  try {
    const db = await connectToMongo();
    const results = await db.collection('Relevant_judgements')
      .find({ user_id: user_id })
      .sort({ Date: -1 })
      .toArray();

    if (results.length > 0) {
      res.json(results);
    } else {
      res.status(404).json({ error: 'Documents not found' });
    }
  } catch (err) {
    console.error('Error fetching documents:', err);
    res.status(500).json({ error: 'An error occurred' });
  }
});

router.get('/S-history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Scenario_history').findOne({ session_id });
    if (result) {
      res.status(200).json(result);
    } else {
      res.status(404).json({ error: 'Session history not found' });
    }
  } catch (err) {
    console.error('Error fetching session history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.get('/L-history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Draft_history').findOne({ session_id });
    if (result) {
      res.status(200).json(result);
    } else {
      res.status(404).json({ error: 'Session history not found' });
    }
  } catch (err) {
    console.error('Error fetching session history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.get('/C-history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Crossquestions_history').findOne({ session_id });
    if (result) {
      res.status(200).json(result);
    } else {
      res.status(404).json({ error: 'Session history not found' });
    }
  } catch (err) {
    console.error('Error fetching session history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.get('/R-history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Relevant_judgements').findOne({ session_id });
    if (result) {
      res.status(200).json(result);
    } else {
      res.status(404).json({ error: 'Session history not found' });
    }
  } catch (err) {
    console.error('Error fetching session history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

/* ─────────────────────────────────────────────────────────────────────
   GET /commonhistory?page=1&limit=15&search=ajith&from=<ISO>&to=<ISO>
   List only — no messages. The View modal loads them from /commonhistory/:id
   ───────────────────────────────────────────────────────────────────── */
router.get('/commonhistory', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 15, 1), 100);
    const skip = (page - 1) * limit;
    const search = String(req.query.search || '').trim();
    const { from, to } = req.query;

    const and = [];

    // search: username / mobile_no / role / title
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      and.push({
        $or: [{ username: rx }, { mobile_no: rx }, { role: rx }, { title: rx }],
      });
    }

    // date range — works whether `Date` is stored as a Date or an ISO string
    if (from || to) {
      const fromDate = from ? new Date(from) : null;
      const toDate = to ? new Date(to) : null;
      if ((fromDate && isNaN(fromDate)) || (toDate && isNaN(toDate))) {
        return res.status(400).json({ msg: 'error', description: 'Invalid date range' });
      }

      const asDate = {};
      const asString = {};
      if (fromDate) {
        asDate.$gte = fromDate;
        asString.$gte = fromDate.toISOString();
      }
      if (toDate) {
        asDate.$lte = toDate;
        asString.$lte = toDate.toISOString();
      }
      and.push({ $or: [{ Date: asDate }, { Date: asString }] });
    }

    const filter = and.length ? { $and: and } : {};

    const db = await connectToMongo();
    const collection = db.collection('chat_history');

    const [docs, totalDocs] = await Promise.all([
      collection
        .aggregate([
          { $match: filter },
          { $sort: { Date: -1, _id: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              session_id: 1,
              user_id: 1,
              title: 1,
              Date: 1,
              username: 1,
              mobile_no: 1,
              email: 1,
              role: 1,
              state: 1,
              message_count: { $size: { $ifNull: ['$messages', []] } },
            },
          },
        ])
        .toArray(),
      collection.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalDocs / limit);

    res.status(200).json({
      msg: 'success',
      result: {
        docs,
        totalDocs,
        limit,
        page,
        totalPages,
        pagingCounter: totalDocs ? skip + 1 : 0,
        hasPrevPage: page > 1,
        hasNextPage: page < totalPages,
        prevPage: page > 1 ? page - 1 : null,
        nextPage: page < totalPages ? page + 1 : null,
      },
    });
  } catch (err) {
    console.error('Error fetching session history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

/* ─────────────────────────────────────────────────────────────────────
   GET /commonhistory/:id  → one chat with its messages (View modal)
   usage / billing are dropped — the modal does not show them.
   ───────────────────────────────────────────────────────────────────── */
router.get('/commonhistory/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // _id may be an ObjectId or a plain string depending on who inserted it
    const idMatch = ObjectId.isValid(id)
      ? { $or: [{ _id: new ObjectId(id) }, { _id: id }] }
      : { _id: id };

    const db = await connectToMongo();
    const doc = await db.collection('chat_history').findOne(idMatch, {
      projection: { 'messages.usage': 0, 'messages.billing': 0 },
    });

    if (!doc) {
      return res.status(404).json({ msg: 'error', description: 'Chat not found' });
    }

    res.status(200).json({ msg: 'success', result: doc });
  } catch (err) {
    console.error('Error fetching chat detail:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.get('/feedback', async (req, res) => {
  try {
    const db = await connectToMongo();
    const result = await db
      .collection('feedback')
      .find({ rating: -1 })
      .sort({ created_at: -1 })
      .toArray();

    res.status(200).json(result);
  } catch (err) {
    console.error('Error fetching feedback history:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

module.exports = router;