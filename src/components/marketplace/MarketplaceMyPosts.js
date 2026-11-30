import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';

const Marketplace_PostRating = (post) => post.rating ?? post.client_rating ?? null;
const Marketplace_FormatMoney = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function MarketplaceMyPosts({ onBack, onWorkspace, onWallet, initialSearch = '' }) {
  const [marketplacePosts, setMarketplacePosts] = useState([]);
  const [marketplacePostsTab, setMarketplacePostsTab] = useState('posts');
  const [marketplacePostFilter, setMarketplacePostFilter] = useState('all');
  const [marketplacePostSearch, setMarketplacePostSearch] = useState(initialSearch);
  const [marketplaceFromDate, setMarketplaceFromDate] = useState('');
  const [marketplaceToDate, setMarketplaceToDate] = useState('');
  const [marketplaceWalletBalance, setMarketplaceWalletBalance] = useState(0);
  useEffect(() => {
    setMarketplacePostSearch(initialSearch);
  }, [initialSearch]);
  useEffect(() => {
    const tabs = document.querySelectorAll('.marketplace_my_posts_tabs button');
    ['My Posts', 'My Work'].forEach((label, index) => {
      const tab = tabs[index];
      if (!tab) return;
      tab.setAttribute('aria-label', label);
      const count = tab.querySelector('b');
      if (count) tab.firstChild.textContent = `${label} `;
    });
   }, []);
   useEffect(() => {
     Marketplace_Api(`/marketplace/requirements/mine`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => {
        const loadedPosts = Array.isArray(result) ? result : result.value || result.data || [];
         setMarketplacePosts(loadedPosts);
      })
     .catch(() => setMarketplacePosts([]));
     }, []);
   useEffect(() => {
     Marketplace_Api(`/marketplace/wallet`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
       .then(Marketplace_ReadResponse)
       .then((result) => setMarketplaceWalletBalance(Number(result?.credit_balance || 0)))
       .catch(() => setMarketplaceWalletBalance(0));
   }, []);
   useEffect(() => {
     const amount = document.querySelector('.marketplace_my_posts_balance strong');
     if (amount) amount.textContent = Marketplace_FormatMoney(marketplaceWalletBalance);
   }, [marketplaceWalletBalance]);
   useEffect(() => {
    const balance = document.querySelector('.marketplace_my_posts_balance');
    if (!balance) return undefined;
    const handleBalanceKeyDown = (event) => { if (event.key === 'Enter' || event.key === ' ') onWallet(); };
    balance.setAttribute('role', 'button');
    balance.setAttribute('tabindex', '0');
    balance.addEventListener('click', onWallet);
    balance.addEventListener('keydown', handleBalanceKeyDown);
    return () => { balance.removeEventListener('click', onWallet); balance.removeEventListener('keydown', handleBalanceKeyDown); };
  }, [onWallet]);
  useEffect(() => {
    const focusSearch = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        document.querySelector('.marketplace_my_posts_search input')?.focus();
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  useEffect(() => {
    const dateInputs = document.querySelectorAll('.marketplace_my_posts_filters input[type="date"]');
    const fromInput = dateInputs[0];
    const toInput = dateInputs[1];
    if (!fromInput || !toInput) return undefined;
    fromInput.value = marketplaceFromDate;
    toInput.value = marketplaceToDate;
    toInput.min = marketplaceFromDate;
    const handleFromChange = (event) => {
      const nextDate = event.target.value;
      setMarketplaceFromDate(nextDate);
      if (marketplaceToDate && marketplaceToDate < nextDate) setMarketplaceToDate('');
    };
    const handleToChange = (event) => setMarketplaceToDate(event.target.value);
    fromInput.addEventListener('change', handleFromChange);
    toInput.addEventListener('change', handleToChange);
    return () => {
      fromInput.removeEventListener('change', handleFromChange);
      toInput.removeEventListener('change', handleToChange);
    };
  }, [marketplaceFromDate, marketplaceToDate]);
   const posts = marketplacePosts.map((post) => {
     const isWork = Boolean(post.is_work || (post.payment_completed && post.work_started));
      const isCancelled = ['cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(post.status || '').toLowerCase());
      const displayStatus = isCancelled ? 'Cancelled' : post.status === 'completed' || post.status === 'draft_in_review' || post.status === 'revision_submitted' || Number(post.draft_count) > 0 ? 'Draft completed' : post.status === 'revision_requested' ? 'Revision requested' : isWork ? 'Draft in progress' : 'Requirement posted';
     return { ...post, isWork, isCancelled, displayStatus };
  });
  const searchedPosts = posts.filter((post) => `${post.title} ${post.description || ''} ${post.displayStatus}`.toLowerCase().includes(marketplacePostSearch.trim().toLowerCase()));
    const visiblePosts = searchedPosts.filter((post) => {
    const postDate = new Date(post.created_at);
    const postDateKey = Number.isNaN(postDate.getTime()) ? '' : [postDate.getFullYear(), String(postDate.getMonth() + 1).padStart(2, '0'), String(postDate.getDate()).padStart(2, '0')].join('-');
    const matchesDate = (!marketplaceFromDate || postDateKey >= marketplaceFromDate) && (!marketplaceToDate || postDateKey <= marketplaceToDate);
     const matchesStatus = marketplacePostsTab === 'work' ? post.isWork : marketplacePostFilter === 'completed' ? post.displayStatus === 'Draft completed' : marketplacePostFilter === 'revision' ? post.displayStatus === 'Revision requested' : marketplacePostFilter === 'cancelled' ? post.isCancelled : true;
     return matchesDate && matchesStatus;
   });
   useEffect(() => {
     const tableHead = document.querySelector('.marketplace_my_posts_table_head');
     const list = document.querySelector('.marketplace_my_posts_list');
     if (!tableHead || !list) return undefined;
     if (!tableHead.querySelector('[data-marketplace-rating-column]')) {
       const ratingHead = document.createElement('span');
       ratingHead.className = 'marketplace_post_rating_heading';
       ratingHead.dataset.marketplaceRatingColumn = 'true';
       ratingHead.textContent = 'RATING';
       tableHead.appendChild(ratingHead);
     }
     list.querySelectorAll('article').forEach((article, index) => {
       const post = visiblePosts[index];
       let ratingCell = article.querySelector('[data-marketplace-rating-cell]');
       if (!ratingCell) {
         ratingCell = document.createElement('div');
         ratingCell.className = 'marketplace_post_rating';
         ratingCell.dataset.marketplaceRatingCell = 'true';
         article.appendChild(ratingCell);
       }
       ratingCell.replaceChildren();
       const rating = Number(Marketplace_PostRating(post));
       if (Number.isFinite(rating) && rating > 0) {
         const value = document.createElement('span');
         value.className = 'marketplace_post_rating_value';
          const stars = document.createElement('span');
          stars.className = 'marketplace_post_rating_stars';
          const filledStars = Math.round(Math.min(5, Math.max(0, rating)));
          stars.setAttribute('aria-label', `${rating.toFixed(1)} out of 5 stars`);
          for (let starIndex = 0; starIndex < 5; starIndex += 1) {
            const star = document.createElement('span');
            star.className = `marketplace_post_rating_star${starIndex < filledStars ? ' is-filled' : ''}`;
            star.textContent = starIndex < filledStars ? '★' : '☆';
            stars.appendChild(star);
          }
          value.append(stars, document.createTextNode(` ${rating.toFixed(1)}`));
         ratingCell.appendChild(value);
       } else {
         const empty = document.createElement('span');
         empty.className = 'marketplace_post_rating_empty';
         empty.textContent = 'Not rated';
         ratingCell.appendChild(empty);
       }
     });
     return undefined;
   }, [visiblePosts, marketplacePostsTab]);
   const completedCount = posts.filter((post) => post.displayStatus === 'Draft completed').length;
   const revisionCount = posts.filter((post) => post.displayStatus === 'Revision requested').length;
  return <div className="marketplace_my_posts"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to Marketplace</button><div className="marketplace_my_posts_heading"><div><h1>My Posts</h1><p>Track the drafting requests you’ve posted to the Legal Marketplace.</p></div><div className="marketplace_my_posts_actions"><label className="marketplace_my_posts_search"><span>⌕</span><input value={marketplacePostSearch} onChange={(event) => setMarketplacePostSearch(event.target.value)} placeholder="Search posts..." /><kbd>⌘K</kbd></label><div className="marketplace_my_posts_balance">▣ <strong>₹12,500.00</strong></div><button type="button" onClick={() => onWorkspace()}>+ &nbsp; Post a requirement</button></div></div><div className="marketplace_my_posts_stats"><div><span>▣</span><small>Total posts</small><strong>{posts.length}</strong></div><div><span>✓</span><small>Draft completed</small><strong>{completedCount}</strong></div><div><span>◴</span><small>Revision requested</small><strong>{revisionCount}</strong></div></div><div className="marketplace_my_posts_filterbar"><div className="marketplace_my_posts_tabs"><button className={marketplacePostsTab === 'posts' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('posts')}>Posts <b>{posts.length}</b></button><button className={marketplacePostsTab === 'work' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('work')}>Work <b>{posts.filter((post) => post.isWork).length}</b></button></div><div className="marketplace_my_posts_filters"><span>Published</span><label>From <input type="date" /></label><span>→</span><label>To <input type="date" /></label></div></div>{marketplacePostsTab === 'posts' && <div className="marketplace_my_posts_subfilters"><button className={marketplacePostFilter === 'all' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('all')}>All posts <b>{posts.length}</b></button><button className={marketplacePostFilter === 'completed' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('completed')}>Completed <b>{completedCount}</b></button><button className={marketplacePostFilter === 'revision' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('revision')}>Needs revision <b>{revisionCount}</b></button></div>}<div className="marketplace_my_posts_table_head"><span>REQUIREMENT</span><span>DOCUMENT</span><span>PUBLISHED</span><span>STATUS</span><span>ACTION</span></div><div className="marketplace_my_posts_list">{visiblePosts.length ? visiblePosts.map((post) => <article key={post.id}><div className="marketplace_post_requirement"><small>REQUIREMENT</small><h2>{post.title}</h2><p>{post.description || 'No description provided.'}</p></div><div className="marketplace_post_document"><b>▤</b><span>{post.title}<small>PDF</small></span></div><div className="marketplace_post_date"><strong>{new Date(post.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong><small>{new Date(post.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div><mark className={post.displayStatus === 'Draft completed' ? 'completed' : post.displayStatus === 'Revision requested' ? 'revision' : 'progress'}><i />{post.displayStatus}</mark><button type="button" onClick={() => onWorkspace(post)}>View status →</button></article>) : <div className="marketplace_quotes_empty"><strong>{marketplacePostsTab === 'work' ? 'No active work yet' : 'No posts found'}</strong><p>{marketplacePostsTab === 'work' ? 'Work appears after payment is completed and the advocate starts working.' : 'Publish a draft request to see it here.'}</p></div>}</div><small className="marketplace_my_posts_count">Showing {visiblePosts.length} of {posts.length} posts</small></div>;
}

export default MarketplaceMyPosts;
