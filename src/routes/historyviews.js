const express = require('express');
const router = express.Router();
const { connectToMongo } = require('../database/mongodb'); 


router.get('/Scenario_history/:user_id', async (req, res) => {
  const { user_id } = req.params;
  try {
    const db = await connectToMongo(); 
    const results = await db.collection('Scenario_history')
      .find({ user_id: user_id })
      .sort({ Date: -1 }) // Sort by created_at in descending order (latest first)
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
      .sort({ Date: -1 }) // Sort by created_at in descending order (latest first)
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
      .sort({ Date: -1 }) // Sort by created_at in descending order (latest first)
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
      .sort({ Date: -1 }) // Sort by created_at in descending order (latest first)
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


router.delete('/Scenario_history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Scenario_history').deleteOne({ session_id });
    if (result.deletedCount > 0) {
      res.json({ message: 'Document deleted successfully' });
    } else {
      res.status(404).json({ error: 'Document not found' });
    }
  } catch (err) {
    console.error('Error deleting document:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.delete('/Draft_history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Draft_history').deleteOne({ session_id });
    if (result.deletedCount > 0) {
      res.json({ message: 'Document deleted successfully' });
    } else {
      res.status(404).json({ error: 'Document not found' });
    }
  } catch (err) {
    console.error('Error deleting document:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.delete('/Crossquestions_history/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Crossquestions_history').deleteOne({ session_id });
    if (result.deletedCount > 0) {
      res.json({ message: 'Document deleted successfully' });
    } else {
      res.status(404).json({ error: 'Document not found' });
    }
  } catch (err) {
    console.error('Error deleting document:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

router.delete('/Relevant_judgements/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('Relevant_judgements').deleteOne({ session_id });
    if (result.deletedCount > 0) {
      res.json({ message: 'Document deleted successfully' });
    } else {
      res.status(404).json({ error: 'Document not found' });
    }
  } catch (err) {
    console.error('Error deleting document:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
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


router.get('/historyfull/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('chat_history').findOne({ session_id });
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


router.delete('/commonhistorydelete/:session_id', async (req, res) => {
  const { session_id } = req.params;
  try {
    const db = await connectToMongo();
    const result = await db.collection('chat_history').deleteOne({ session_id });
    if (result.deletedCount > 0) {
      res.json({ message: 'Document deleted successfully' });
    } else {
      res.status(404).json({ error: 'Document not found' });
    }
  } catch (err) {
    console.error('Error deleting document:', err.message);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

const LABELS = {
  requested: "Waiting for advocate",
  in_review: "Advocate reviewing",
  changes_requested: "Changes requested",
  approved: "Approved",
  edited_after_approval: "Edited after approval",
};
const SHORT = {
  requested: "With advocate",
  in_review: "In review",
  changes_requested: "Changes",
  approved: "Approved",
  edited_after_approval: "Edited",
};

const ACTIVE_REVIEW = {
  deleted: { $ne: true },
  "review_request.status": { $exists: true, $ne: "cancelled" },
};

// One query for every chat on this page -> { session_id: flag }
async function getFlags(db, userId, sessionIds) {
  if (!sessionIds.length) return {};

  const rows = await db.collection("drafts").find(
    { user_id: String(userId), session_id: { $in: sessionIds }, ...ACTIVE_REVIEW },
    { projection: { session_id: 1, review_request: 1 } }
  ).sort({ "review_request.updated_at": -1 }).toArray();

  const flags = {};
  for (const d of rows) {
    const r = d.review_request || {};
    const f = flags[d.session_id];
    if (!f) {
      // sorted, so the first row per chat is the latest review
      flags[d.session_id] = {
        status: r.status,
        label: LABELS[r.status] || r.status,
        short: SHORT[r.status] || r.status,
        draft_id: d._id,
        unseen: !!r.user_unseen,
        count: 1,
      };
    } else {
      f.count += 1;
      if (r.user_unseen) f.unseen = true; // any unseen draft => chat unseen
    }
  }
  return flags;
}

// Bell: counts unseen chats across ALL of the user's chats, not just this page,
// so it stays right when the unseen chat is on page 3.
async function getUnseenSummary(db, userId) {
  const rows = await db.collection("drafts").find(
    { user_id: String(userId), "review_request.user_unseen": true, ...ACTIVE_REVIEW },
    { projection: { session_id: 1 } }
  ).sort({ "review_request.updated_at": -1 }).toArray();

  const sessions = [...new Set(rows.map(d => d.session_id))];
  return {
    unseen_chats: sessions.length,
    first_unseen_session_id: sessions[0] || null, // bell click opens this one
  };
}

router.get('/commonhistory/:user_id', async (req, res) => {
  const { user_id } = req.params;
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
  const skip = Math.max(parseInt(req.query.skip) || 0, 0);

  try {
    const db = await connectToMongo();
    const filter = { user_id: user_id };

    const [total, results] = await Promise.all([
      db.collection('chat_history').countDocuments(filter),
      db.collection('chat_history')
        .find(filter, { projection: { _id: 1, session_id: 1, user_id: 1, title: 1,response_mode: 1, Date: 1 } })
        .sort({ Date: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    ]);

    const sessionIds = results.map(c => c.session_id).filter(Boolean);
    const [flags, bell] = await Promise.all([
      getFlags(db, user_id, sessionIds),
      getUnseenSummary(db, user_id),
    ]);

    const data = results.map(c => ({ ...c, flag: flags[c.session_id] || null }));

    // Empty page is a normal result (new user / scrolled past the end), not a 404.
    res.json({
      data,
      total,
      hasMore: skip + results.length < total,
      ...bell,
    });
  } catch (err) {
    console.error('Error fetching documents:', err);
    res.status(500).json({ error: 'An error occurred' });
  }
});

module.exports = { getFlags, getUnseenSummary, LABELS, SHORT };



module.exports = router;
