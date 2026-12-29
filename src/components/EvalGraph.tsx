import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyzedMove } from '../types/chess';
import { evalToChartPawns, formatEval } from '../engine/scoreUtils';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export function EvalGraph({ moves, currentPly, onSelectPly }: EvalGraphProps) {
  if (moves.length === 0) {
    return (
      <div className="h-32 flex items-center justify-center text-xs text-slate-500">
        Run a Game Review to generate the full evaluation graph.
      </div>
    );
  }

  const data = [
    {
      ply: 0,
      label: 'Start',
      value: evalToChartPawns(moves[0].evalBefore),
      evalText: formatEval(moves[0].evalBefore),
      classification: 'book',
    },
    ...moves.map((m) => ({
      ply: m.ply,
      label: `${m.moveNumber}${m.side === 'w' ? '.' : '...'} ${m.san}`,
      value: evalToChartPawns(m.evalAfter),
      evalText: formatEval(m.evalAfter),
      classification: m.classification,
    })),
  ];

  return (
    <div className="h-36 w-full select-none">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
          onClick={(state) => {
            if (state && typeof state.activeTooltipIndex === 'number') {
              const target = data[state.activeTooltipIndex];
              if (target) onSelectPly(target.ply);
            }
          }}
        >
          <defs>
            <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.55} />
              <stop offset="50%" stopColor="#64748b" stopOpacity={0.12} />
              <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.45} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="ply"
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[-8, 8]}
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
          />
          <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
          <ReferenceLine x={currentPly} stroke="#38bdf8" strokeWidth={2} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '0.5rem',
              fontSize: '12px',
              color: '#f1f5f9',
            }}
            formatter={(_val, _name, item) => [
              item.payload.evalText,
              item.payload.label,
            ]}
            labelFormatter={(ply) => `Ply ${ply}`}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#evalFill)"
            isAnimationActive={false}
            activeDot={{ r: 5, fill: '#38bdf8', stroke: '#0f172a', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
