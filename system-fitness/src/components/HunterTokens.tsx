import { useEffect, useState } from 'react'
import { Check, Coins, Hammer } from 'lucide-react'
import { getSupabaseBrowserClient } from '../lib/supabase'
import { Popup } from './Popup/Popup'
import controls from './Popup/Controls.module.css'
import s from './HunterTokens.module.css'

export function TokenIcon({size=18}:{size?:number}){
  return <svg className={s.token} aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
    <path d="M16 1 29 8.5v15L16 31 3 23.5v-15Z" fill="#442398" stroke="#cbb5ff" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="m16 2 12 7-5 3-7-4-7 4-5-3Z" fill="#e1caff"/>
    <path d="m4 9 5 3v8l-5 3Z" fill="#a98aff"/>
    <path d="m28 9-5 3v8l5 3Z" fill="#7441e5"/>
    <path d="m16 30-12-7 5-3 7 4 7-4 5 3Z" fill="#9459fa"/>
    <path d="M16 2v6l7 4 5-3ZM4 23l12 7v-6l-7-4Z" fill="#bc9bff"/>
    <path d="m16 6 8.5 5v10L16 26l-8.5-5V11Z" fill="#5726c5" stroke="#33197d"/>
    <path d="m16 7 2.4 6.5L24 16l-5.6 2.5L16 25l-2.4-6.5L8 16l5.6-2.5Z" fill="#f5f1ff"/>
  </svg>
}

export type RewardAmounts={gold:number;tokens:number;iron:number}
export function Rewards({value}:{value:RewardAmounts}){
  return <span className={s.rewards}>
    {value.gold>0 && <span role="img" title={value.gold+' Gold'} aria-label={value.gold+' Gold'}><Coins size={15} aria-hidden/>{value.gold}</span>}
    {value.tokens>0 && <span className={s.violet} role="img" title="Hunter Tokens" aria-label={value.tokens+(value.tokens===1?' Hunter Token':' Hunter Tokens')}><TokenIcon size={16}/>{value.tokens}</span>}
    {value.iron>0 && <span className={s.iron} role="img" title="Iron fragments" aria-label={value.iron+' Iron fragments'}><Hammer size={14} aria-hidden/>{value.iron}</span>}
  </span>
}

export function WalletBadges({gold,tokens}:{gold:number;tokens?:number}){
  const [open,setOpen]=useState(false)
  return <div className={s.wallet}>
    <span role="img" title="Gold" aria-label={gold+' Gold'}><Coins size={16} aria-hidden/>{gold.toLocaleString('en-US')}</span>
    {tokens!=null && <button type="button" aria-haspopup="dialog" title="Hunter Tokens"
      aria-label={tokens+' Hunter Tokens, view rewards'} onClick={()=>setOpen(true)}>
      <TokenIcon/>{tokens.toLocaleString('en-US')}
    </button>}
    {open && <TokenGuide close={()=>setOpen(false)}/>}
  </div>
}

const sources = [
  ['dungeon','Dungeon Gates','Spend a key by beating a boss at your rank or higher. Minimum gate rank D.'],
  ['raid','Clan boss','Clear every stage of a camera-checked clan boss raid.'],
  ['pvp','Public PvP','Earn Rank A or higher and win a public match against another active hunter. Free and Gold matches count.'],
] as const
type Source = typeof sources[number][0]
type Receipts = Partial<Record<Source,string>>

function useTokenReceipts() {
  const [receipts,setReceipts]=useState<Receipts|null>()
  useEffect(()=>{
    let active=true
    async function load(){
      try {
        const {data,error}=await getSupabaseBrowserClient().rpc('weekly_tokens')
        if(active)setReceipts(error?null:data)
      } catch { if(active)setReceipts(null) }
    }
    void load()
    return ()=>{active=false}
  },[])
  return receipts
}

export function TokenReward({source,eventId}:{source:Source;eventId:string}){
  const receipts=useTokenReceipts()
  return eventId && receipts?.[source]===eventId?<strong role="status"><TokenIcon/> +1 Hunter Token</strong>:null
}

export function TokenGuide({close}:{close:()=>void}){
  const receipts=useTokenReceipts()
  return <Popup title="Hunter Tokens" icon={<TokenIcon size={30}/>} onClose={close}>
    <p className={controls.description}>Earn one Token per challenge each week. Resets Monday at midnight UTC+8.</p>
    <div className={controls.choices}>
      {sources.map(([id,title,description])=><div key={id}>
        <strong>{title}</strong>
        {receipts?.[id] && <span> <Check size={14}/> Earned</span>}
        <small>{description}</small>
      </div>)}
      {receipts===null && <p role="status">Weekly progress unavailable. Check your wallet history.</p>}
    </div>
    <div className={s.once}>
      <strong><TokenIcon/> One-time achievements</strong>
      <p className={controls.description}>Earn one Token for each Rank A or higher exam trophy, Limitless, Grand Champion and Eternal. Claim them in Profile → Achievements.</p>
    </div>
  </Popup>
}
