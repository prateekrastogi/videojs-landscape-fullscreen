/**
 * Set inline styles on an element.
 *
 * @param  {HTMLElement} element
 *         The element to style.
 *
 * @param  {Object} style
 *         Values by property name.
 *
 * @return {Function}
 *         Puts back the element's own values.
 */
const applyStyle = (element, style) => {
  const undo = Object.keys(style).map((property) => {
    const value = element.style.getPropertyValue(property);
    const priority = element.style.getPropertyPriority(property);

    element.style.setProperty(property, style[property], 'important');

    return () => element.style.setProperty(property, value, priority);
  });

  return () => undo.forEach((undoProperty) => undoProperty());
};

export default applyStyle;
