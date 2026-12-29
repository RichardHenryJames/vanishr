import { domMax } from 'motion/react';

// `domMax` (not `domAnimation`) because the bottom sheet is dragged. Loaded lazily, so it never reaches first-load JS.
export default domMax;
