import { categories } from '@/content/categories';
import { popularToolIds } from '@/content/popular';
import { toolPath } from '@/lib/tool';
import { absoluteUrl, siteConfig } from '@/site.config';
import {
  allTools,
  getToolById,
  presetToolsInCategory,
  primaryToolsInCategory,
  toolCount,
} from '@/site/registry';
import { s } from '@/strings/site/pages';

export const dynamic = 'force-static';

/**
 * Machine-readable site overview for AI search engines and assistants (llms.txt).
 * Built dynamically from siteConfig and the tool registry.
 */
export function GET() {
  const total = toolCount();
  const shortcuts = allTools.filter((tool) => tool.preset !== undefined).length;
  const primary = total - shortcuts;
  const popular = popularToolIds
    .map((id) => getToolById(id))
    .filter((tool) => tool !== undefined)
    .slice(0, 28);

  const errorReportsOn = process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true';

  const lines: string[] = [
    `# ${siteConfig.name}`,
    '',
    s.llmsSummary(siteConfig.name, absoluteUrl('/'), total, categories.length, siteConfig.teamName),
    '',
    s.llmsPrivacyFacts(siteConfig.analytics, errorReportsOn),
    ...(siteConfig.namesake
      ? [
          '',
          s.llmsIndependence(
            siteConfig.domainName,
            siteConfig.namesake.domain,
            siteConfig.namesake.url,
          ),
        ]
      : []),
    '',
    s.llmsCorePagesHeading,
    s.llmsHomeLink(absoluteUrl('/'), total),
    s.llmsAllToolsLink(absoluteUrl('/tools/'), categories.length),
    s.llmsToolsJsonLink(absoluteUrl('/tools.json'), primary, shortcuts, categories.length),
    s.llmsAboutLink(absoluteUrl('/about/'), siteConfig.name),
    s.llmsPrivacyLink(absoluteUrl('/privacy/')),
    s.llmsVerifyLink(absoluteUrl('/verify/')),
    s.llmsLicensesLink(absoluteUrl('/licenses/')),
    '',
    s.llmsCategoriesHeading,
    ...categories.map((category) =>
      s.llmsCategoryItem(
        category.name,
        absoluteUrl(`/${category.id}/`),
        primaryToolsInCategory(category.id).length,
        presetToolsInCategory(category.id).length,
        category.description,
      ),
    ),
    '',
    s.llmsPopularHeading,
    ...popular.map(
      (tool) => `- [${tool.title}](${absoluteUrl(toolPath(tool))}): ${tool.description}`,
    ),
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
