# image-layout

Where pictures go when several are joined into one, one is cut into tiles, or many are laid out on
pages. Pure arithmetic on sizes in whole pixels: it runs anywhere and draws nothing. Decode, draw
and encode with `@/engines/image-canvas`. Import from `@/engines/image-layout`.

| Function                                 | Does                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `planComposite(sizes, options)`          | Output size and one rectangle per picture for `layout` `horizontal`, `vertical` or `grid` (`columns`), with `match` (`none`, `smallest`, `largest` along the joining edge; grid cells otherwise), `alignX`, `alignY`, `spacing`, `padding`. |
| `fitRect(source, box, alignX?, alignY?)` | The largest rectangle with the source's proportions inside a box, aligned in it. May enlarge.                                                                                                                                               |
| `planTiles(size, rows, columns)`         | Tiles row by row from the top left. Edges are rounded so tiles differ by at most one pixel and cover every pixel exactly once.                                                                                                              |
| `planSheet(count, options)`              | Square thumbnail cells on pages (`page`, `columns`, `margin`, `gap`, `captionHeight`), centred across the page, spilling onto as many pages as needed.                                                                                      |

Every function throws a `ToolError` with a plain message for impossible input: no pictures, a size
under one pixel, a count outside 1 to 100, negative spacing, a tile under one pixel, a page too
small for its grid. The output size is not checked against the canvas limits: pass the plan to
`checkOutputSize` from `@/engines/image-canvas` before drawing.
