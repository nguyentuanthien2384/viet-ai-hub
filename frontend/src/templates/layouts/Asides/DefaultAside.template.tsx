import React from 'react';
import { AI_CATEGORIES, AI_MODULES } from '@/config/aiCatalog.config';
import Aside, { AsideBody, AsideFooter, AsideHead } from '../../../components/layouts/Aside/Aside';
import LogoAndAsideTogglePart from './_parts/LogoAndAsideToggle.part';
import DarkModeSwitcherPart from './_parts/DarkModeSwitcher.part';
import Nav, {
	NavItem,
	NavSeparator,
	NavTitle,
} from '../../../components/layouts/Navigation/Nav';
import Badge from '../../../components/ui/Badge';

const DefaultAsideTemplate = () => {
	return (
		<Aside>
			<AsideHead>
				<LogoAndAsideTogglePart />
			</AsideHead>
			<AsideBody>
				<Nav>
					<NavItem text='AI Hub' to='/ai/dashboard' icon='HeroSquares2X2' />

					{AI_CATEGORIES.map((category) => (
						<React.Fragment key={category.id}>
							<NavSeparator />
							<NavTitle>{category.i18nKey}</NavTitle>
							{AI_MODULES.filter((mod) => mod.category === category.id).map((mod) => (
								<NavItem
									key={mod.id}
									text={mod.navText}
									to={mod.to}
									icon={mod.icon}>
									{mod.status === 'preview' && (
										<Badge
											variant='outline'
											color='amber'
											className='!border-transparent text-[10px] leading-none'>
											Preview
										</Badge>
									)}
								</NavItem>
							))}
						</React.Fragment>
					))}
				</Nav>
			</AsideBody>
			<AsideFooter>
				<DarkModeSwitcherPart />
			</AsideFooter>
		</Aside>
	);
};

export default DefaultAsideTemplate;
