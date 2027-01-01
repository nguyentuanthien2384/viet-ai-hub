import { RefObject, useEffect, useState } from 'react';

interface Options {
	sectionElementRefs: RefObject<HTMLElement | null>[];
	offsetPx?: number;
	activeSectionDefault?: number;
}

const useScrollSpy = ({ sectionElementRefs, offsetPx = 0, activeSectionDefault = 0 }: Options) => {
	const [active, setActive] = useState(activeSectionDefault);
	useEffect(() => {
		let frame = 0;
		const measure = () => {
			frame = 0;
			let next = activeSectionDefault;
			sectionElementRefs.forEach(({ current }, index) => {
				if (current && current.getBoundingClientRect().top + offsetPx <= 0) next = index;
			});
			setActive(next);
		};
		const schedule = () => {
			if (!frame) frame = window.requestAnimationFrame(measure);
		};
		schedule();
		window.addEventListener('scroll', schedule, true);
		window.addEventListener('resize', schedule);
		return () => {
			window.cancelAnimationFrame(frame);
			window.removeEventListener('scroll', schedule, true);
			window.removeEventListener('resize', schedule);
		};
	}, [activeSectionDefault, offsetPx, sectionElementRefs]);
	return active;
};
export default useScrollSpy;
