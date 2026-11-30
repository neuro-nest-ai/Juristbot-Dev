const { getPool } = require('../database/db');
const db = getPool();


exports.SubscriptionPlan = (req, res) => {
  db.query(`SELECT * FROM  subscription_plans WHERE disabled = 0`,null,(err,result)=>{
if(err){
throw err;
}
res.status(200).send(result)
})
};


