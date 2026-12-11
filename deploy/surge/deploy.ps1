param(
  [string]$Domain = "your-study-desk.surge.sh"
)
npm install
npm run build
npx surge public $Domain
