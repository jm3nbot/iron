import type { CSSProperties } from "react";

const flocks = {
  near: [[0,0], [22,-11], [43,-15], [25,9], [56,14]],
  distant: [[0,0], [24,-13], [43,4], [65,-20], [107,-9], [123,-19]],
};

// Separate foreground, water and sky layers keep the type and mountains still.
export function Wilderness({ still }: { still: boolean }) {
  return <div className="wilderness" data-still={still} aria-hidden="true">
    <div className="haze"/>
    {Object.entries(flocks).map(([depth, birds]) => (
      <div className={`flock ${depth}`} key={depth}>
        {birds.map(([x,y],i) =>
          <svg key={i} width={i % 2 ? 13 : 17} height="12" viewBox="0 0 20 12"
            style={{ left: x, top: y, animationDelay: -i * .37 + "s" }}>
            <path d="M0 2Q6 1 10 7Q14 1 20 2Q13 3 10 10Q7 3 0 2Z" fill="currentColor"/>
          </svg>)}
      </div>
    ))}
    {Array.from({length: 15}, (_, i) =>
      <i className="pollen" key={i} style={{left: (7+i*37)%100+"%", bottom: (i*23)%60+"%",
        animationDuration: 10+i%8+"s", animationDelay: -i*3.7+"s", "--drift": i%2 ? "32px" : "-24px"} as CSSProperties}/>)}
    {Array.from({length: 10}, (_, i) =>
      <i className="glint" key={i} style={{left: (43+i*17%22)+"%", bottom: (2+i*7%13)+"%",
        animationDelay: -i*1.61+"s", width: 9+i%5*5}}/>)}
  </div>;
}
